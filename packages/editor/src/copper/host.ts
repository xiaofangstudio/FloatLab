/**
 * Copper 宿主函数（`__h_xxx`）的实现：把 Copper 里的舞台动作接到 VM 的 target / runtime 方法上。
 *
 * 这些函数是在 wasm 的 `copper_thread_call` 内部同步回调进来的，所以这里**不能**再调
 * wasm 导出（copper_new_thread / copper_thread_dispose / copper_reset_all）——那会在 Rust 的
 * RefCell 借用期间再次 borrow_mut。需要新建/销毁线程的事（广播、停止全部）都交给
 * controller 排到本帧 tick 结束后再做。
 *
 * 约定：参数与返回值都经过 JSON。数字 = number，字符串 = string，布尔 = boolean，
 * 列表 = string[]，NaN/undefined 一律归成 0 / ""。
 */

import {handleStdlibCall} from './stdlibHost';

export interface HostContext {
    /** 当前正在跑的那条 Copper 线程对应的 target */
    target: any;
    runtime: any;
    /** 线程 id（用来存等待截止时间） */
    tid: number;
    requestBroadcast(name: string): void;
    requestStopAll(): void;
    requestStopOther(): void;
    /** 内部：等待类积木的截止时间 */
    waitDeadline: Map<number, number>;
}

export type HostHandler = (name: string, args: unknown[]) => unknown;

export const toNumber = (v: unknown): number => {
    if (typeof v === 'number') {
        return Number.isFinite(v) ? v : 0;
    }
    if (typeof v === 'boolean') {
        return v ? 1 : 0;
    }
    if (v === null || v === undefined) {
        return 0;
    }
    if (Array.isArray(v)) {
        return 0;
    }
    const n = Number(String(v).trim());
    return Number.isFinite(n) ? n : 0;
};

export const toStringScratch = (v: unknown): string => {
    if (v === null || v === undefined) {
        return '';
    }
    if (typeof v === 'number') {
        if (Number.isNaN(v)) {
            return 'NaN';
        }
        if (Number.isInteger(v)) {
            return String(v);
        }
        return String(v);
    }
    if (typeof v === 'boolean') {
        return v ? 'true' : 'false';
    }
    if (Array.isArray(v)) {
        return v.map(toStringScratch).join(' ');
    }
    if (typeof v === 'object') {
        return '';
    }
    return String(v);
};

export const toBoolean = (v: unknown): boolean => {
    if (typeof v === 'boolean') {
        return v;
    }
    if (typeof v === 'string') {
        return v.length > 0 && v !== '0' && v !== 'false';
    }
    return Boolean(v);
};

/** Scratch 的 compare：两边都像数字就按数字比，否则不分大小写按字符串比。返回 -1 / 0 / 1 */
const scratchCompare = (a: unknown, b: unknown): number => {
    const isNumeric = (x: unknown): boolean => {
        if (typeof x === 'number') {
            return Number.isFinite(x);
        }
        if (typeof x === 'boolean') {
            return true;
        }
        if (typeof x === 'string') {
            if (x.trim() === '') {
                return false;
            }
            return Number.isFinite(Number(x));
        }
        return false;
    };
    if (isNumeric(a) && isNumeric(b)) {
        const na = toNumber(a);
        const nb = toNumber(b);
        return na < nb ? -1 : na > nb ? 1 : 0;
    }
    const sa = toStringScratch(a).toLowerCase();
    const sb = toStringScratch(b).toLowerCase();
    return sa < sb ? -1 : sa > sb ? 1 : 0;
};

const wrapDirection = (deg: number): number => {
    let d = deg % 360;
    if (d > 180) {
        d -= 360;
    }
    if (d <= -180) {
        d += 360;
    }
    return d;
};

/** 按 opcode 在 VM 的扩展积木表里找参数名（args0 的 name，或 json.inputs/fields 的键）。 */
function extensionArgNames(runtime: any, opcode: string): string[] {
    try {
        for (const cat of runtime?._blockInfo ?? []) {
            for (const b of cat?.blocks ?? []) {
                const json = b?.json;
                if (!json || json.type !== opcode) {
                    continue;
                }
                const args0 = json.args0 || json.arguments;
                if (Array.isArray(args0)) {
                    return args0.map((x: any) => x?.name).filter(Boolean);
                }
                return [...Object.keys(json.inputs || {}), ...Object.keys(json.fields || {})];
            }
        }
    } catch {
        // 往下走：没有参数表就按空对象调
    }
    return [];
}

/** 给扩展积木函数造一个最小可用的 BlockUtility（target / runtime / thread）。 */
function makeExtensionUtil(ctx: HostContext): any {
    const util: any = {
        target: ctx.target,
        runtime: ctx.runtime,
        thread: {target: ctx.target, runtime: ctx.runtime, stack: [], status: 0, justReported: null, requestRedraw: false},
        yield(): void {
            util.thread.yield = true;
        },
        requestRedraw(): void {
            try {
                ctx.runtime?.requestRedraw?.();
            } catch {
                // 忽略
            }
        },
        startBranch(): void {},
        stopThisScript(): void {},
        toggleStatus(): void {},
        setStatus(): void {},
        report(x: unknown): void {
            util.thread.justReported = x;
        },
        initParams(): void {},
        pushParam(): void {},
        popParam(): unknown {
            return 0;
        },
        getParam(): unknown {
            return 0;
        },
        isUsingCloudData(): boolean {
            return false;
        },
        canKillThread(): boolean {
            return true;
        },
        isKilledThread(): boolean {
            return false;
        }
    };
    return util;
}

// 手动内存（指针）与对象表：句柄跨 Copper 边界用字符串，内容留在宿主进程里。
const copperMemory = new Map<number, unknown>();
let copperMemSeq = 0;
const copperObjects = new Map<number, {cls: string; fields: Record<string, unknown>}>();
let copperObjSeq = 0;
const ptrKey = (h: unknown): number | null => {
    const m = /^ptr#(-?\d+)$/.exec(toStringScratch(h));
    return m ? Number(m[1]) : null;
};
const objOf = (h: unknown): {cls: string; fields: Record<string, unknown>} | null => {
    const m = /^obj#(\d+)$/.exec(toStringScratch(h));
    return m ? copperObjects.get(Number(m[1])) ?? null : null;
};

function callExtensionOp(ctx: HostContext, a: unknown[], warned: Set<string>): unknown {
    const opcode = toStringScratch(a[0]);
    const runtime: any = ctx.runtime;
    const fn = runtime?._primitives?.[opcode];
    if (typeof fn !== 'function') {
        if (!warned.has(`ext:${opcode}`)) {
            warned.add(`ext:${opcode}`);
            console.warn(`[copper] 扩展积木未注册：${opcode}`);
        }
        return 0;
    }
    const names = extensionArgNames(runtime, opcode);
    const argsObj: Record<string, unknown> = {};
    for (let i = 0; i < names.length; i++) {
        argsObj[names[i]] = a[i + 1];
    }
    let res: unknown;
    try {
        res = fn(argsObj, makeExtensionUtil(ctx));
    } catch (err) {
        console.warn(`[copper] 扩展积木执行出错：${opcode}`, err);
        return 0;
    }
    if (res && typeof (res as {then?: unknown}).then === 'function') {
        if (!warned.has(`ext-async:${opcode}`)) {
            warned.add(`ext-async:${opcode}`);
            console.warn(`[copper] 扩展积木返回 Promise，Copper v1 暂不支持挂起：${opcode}`);
        }
        return 0;
    }
    return res === undefined || res === null ? 0 : res;
}

export function createHostHandler(getCtx: () => HostContext | null): HostHandler {
    const warned = new Set<string>();
    // 字典用不透明句柄（"dict#1"）跨 Copper 边界传递：Copper 侧只当字符串存着，内容留在宿主。
    const dicts = new Map<number, Record<string, unknown>>();
    let dictSeq = 0;
    const dictOf = (h: unknown): Record<string, unknown> | null => {
        const m = /^dict#(\d+)$/.exec(toStringScratch(h));
        return m ? dicts.get(Number(m[1])) ?? null : null;
    };

    // ---- 舞台动作辅助 ----
    const stageOf = (ctx: HostContext): any => ctx.runtime.getTargetForStage?.() ?? null;

    const costumesOf = (target: any): Array<{name: string}> => {
        try {
            return target?.getCostumes?.() ?? [];
        } catch {
            return [];
        }
    };

    const resolveCostumeIndex = (list: Array<{name: string}>, which: unknown): number => {
        if (list.length === 0) {
            return -1;
        }
        const s = toStringScratch(which);
        const asNumber = Number(s);
        if (s.trim() !== '' && Number.isFinite(asNumber) && Number.isInteger(asNumber)) {
            const idx = ((Math.round(asNumber) - 1) % list.length + list.length) % list.length;
            return idx;
        }
        const needle = s.toLowerCase();
        const found = list.findIndex(c => String(c.name).toLowerCase() === needle);
        return found;
    };

    const setCostumeOf = (target: any, which: unknown): void => {
        if (!target?.getCostumes) {
            return;
        }
        const list = costumesOf(target);
        const idx = resolveCostumeIndex(list, which);
        if (idx >= 0) {
            target.setCostume(idx);
            return;
        }
        // 找不到就保持原样：Scratch 的「换成造型」找不到名字时不切换
        const s = toStringScratch(which);
        if (!Number.isFinite(Number(s))) {
            return;
        }
    };

    const nextCostumeOf = (target: any): void => {
        const list = costumesOf(target);
        if (list.length === 0) {
            return;
        }
        const cur = typeof target.currentCostume === 'number' ? target.currentCostume : 0;
        target.setCostume((cur + 1) % list.length);
    };

    const spriteByName = (ctx: HostContext, name: string): any => {
        const wanted = name.toLowerCase();
        const targets = ctx.runtime.targets ?? [];
        for (const t of targets) {
            if (t && !t.isStage && typeof t.getName === 'function') {
                if (String(t.getName()).toLowerCase() === wanted) {
                    return t;
                }
            }
        }
        return null;
    };

    const resolvePosition = (ctx: HostContext, to: unknown): {x: number; y: number} | null => {
        const s = toStringScratch(to);
        if (s === '_mouse_' || s === '鼠标指针') {
            const mouse = ctx.runtime.ioDevices?.mouse;
            return {x: toNumber(mouse?.getScratchX?.()), y: toNumber(mouse?.getScratchY?.())};
        }
        if (s === '_random_' || s === '随机位置') {
            const sw = toNumber(ctx.runtime.stageWidth) || 480;
            const sh = toNumber(ctx.runtime.stageHeight) || 360;
            return {x: (Math.random() * 2 - 1) * (sw / 2), y: (Math.random() * 2 - 1) * (sh / 2)};
        }
        const other = spriteByName(ctx, s);
        if (other) {
            return {x: toNumber(other.x), y: toNumber(other.y)};
        }
        return null;
    };

    const ensureVariable = (ctx: HostContext, id: string): any => {
        const target = ctx.target;
        try {
            const v = target?.lookupVariableById?.(id);
            if (v) {
                return v;
            }
        } catch {
            // ignore
        }
        const stage = stageOf(ctx);
        return stage?.variables?.[id] ?? target?.variables?.[id] ?? null;
    };

    const ensureList = (ctx: HostContext, id: string): unknown[] | null => {
        const v = ensureVariable(ctx, id);
        if (!v) {
            return null;
        }
        if (!Array.isArray(v.value)) {
            v.value = [];
        }
        return v.value;
    };

    const machine = (ctx: HostContext): any => ctx.target;

    const handlers: Record<string, (args: unknown[], ctx: HostContext) => unknown> = {
        // ---- 真假 / 数字 / 运算 ----
        nop: () => 0,
        num: (a) => toNumber(a[0]),
        truthy: (a) => (toBoolean(a[0]) ? 1 : 0),
        cmp: (a) => {
            const op = toStringScratch(a[0]);
            if (op === 'contain') {
                return toStringScratch(a[1]).toLowerCase().includes(toStringScratch(a[2]).toLowerCase());
            }
            const r = scratchCompare(a[1], a[2]);
            if (op === 'lt') {
                return r < 0;
            }
            if (op === 'gt') {
                return r > 0;
            }
            return r === 0;
        },
        mod: (a) => {
            const n = toNumber(a[0]);
            const m = toNumber(a[1]);
            if (m === 0) {
                return 0;
            }
            let r = n % m;
            if (r / m < 0) {
                r += m;
            }
            return r;
        },
        mathop: (a) => {
            const op = toStringScratch(a[0]).toLowerCase();
            const x = toNumber(a[1]);
            switch (op) {
            case 'abs': return Math.abs(x);
            case 'floor': return Math.floor(x);
            case 'ceiling': return Math.ceil(x);
            case 'sqrt': return Math.sqrt(x);
            case 'sin': return Math.sin(Math.PI * x / 180);
            case 'cos': return Math.cos(Math.PI * x / 180);
            case 'tan': {
                const angle = x % 360;
                if (angle === 90 || angle === -270) {
                    return Infinity;
                }
                if (angle === -90 || angle === 270) {
                    return -Infinity;
                }
                return Math.tan(Math.PI * angle / 180);
            }
            case 'asin': return Math.asin(x) * 180 / Math.PI;
            case 'acos': return Math.acos(x) * 180 / Math.PI;
            case 'atan': return Math.atan(x) * 180 / Math.PI;
            case 'ln': return Math.log(x);
            case 'log': return Math.log10(x);
            case 'e ^': return Math.exp(x);
            case '10 ^': return 10 ** x;
            case 'round': {
                // Scratch 的 round：四舍五入（.5 往正方向）
                return Math.round(x);
            }
            default: return 0;
            }
        },
        rand: (a) => {
            const from = toNumber(a[0]);
            const to = toNumber(a[1]);
            const low = Math.min(from, to);
            const high = Math.max(from, to);
            if (Number.isInteger(from) && Number.isInteger(to)) {
                return Math.floor(Math.random() * (high - low + 1)) + low;
            }
            return Math.random() * (high - low) + low;
        },
        join: (a, _ctx) => toStringScratch(a[0]) + toStringScratch(a[1]),
        letter: (a) => {
            const idx = toNumber(a[0]) - 1;
            const s = toStringScratch(a[1]);
            if (idx < 0 || idx >= s.length) {
                return '';
            }
            return s.charAt(idx);
        },
        length: (a) => toStringScratch(a[0]).length,

        // ---- 变量 / 列表 ----
        var_get: (a, ctx) => {
            const v = ensureVariable(ctx, toStringScratch(a[0]));
            if (!v) {
                return 0;
            }
            const value = v.value;
            if (Array.isArray(value)) {
                return value.map((x: unknown) => toStringScratch(x));
            }
            return value;
        },
        var_set: (a, ctx) => {
            const v = ensureVariable(ctx, toStringScratch(a[0]));
            if (v) {
                v.value = a[1] === null || a[1] === undefined ? '' : a[1];
            }
            return 0;
        },
        var_change: (a, ctx) => {
            const v = ensureVariable(ctx, toStringScratch(a[0]));
            if (v) {
                v.value = toNumber(v.value) + toNumber(a[1]);
            }
            return 0;
        },
        var_vis: () => 0,
        list_get: (a, ctx) => {
            const list = ensureList(ctx, toStringScratch(a[0]));
            return list ? list.map(x => toStringScratch(x)) : [];
        },
        list_item: (a, ctx) => {
            const list = ensureList(ctx, toStringScratch(a[0]));
            if (!list) {
                return '';
            }
            const idx = Math.round(toNumber(a[1])) - 1;
            if (idx < 0 || idx >= list.length) {
                return '';
            }
            return toStringScratch(list[idx]);
        },
        list_index: (a, ctx) => {
            const list = ensureList(ctx, toStringScratch(a[0]));
            if (!list) {
                return 0;
            }
            const needle = toStringScratch(a[1]).toLowerCase();
            for (let i = 0; i < list.length; i++) {
                if (toStringScratch(list[i]).toLowerCase() === needle) {
                    return i + 1;
                }
            }
            return 0;
        },
        list_length: (a, ctx) => {
            const list = ensureList(ctx, toStringScratch(a[0]));
            return list ? list.length : 0;
        },
        list_contains: (a, ctx) => {
            const list = ensureList(ctx, toStringScratch(a[0]));
            if (!list) {
                return false;
            }
            const needle = toStringScratch(a[1]).toLowerCase();
            return list.some(x => toStringScratch(x).toLowerCase() === needle);
        },
        list_add: (a, ctx) => {
            const list = ensureList(ctx, toStringScratch(a[0]));
            if (list) {
                list.push(toStringScratch(a[1]));
            }
            return 0;
        },
        list_delete: (a, ctx) => {
            const list = ensureList(ctx, toStringScratch(a[0]));
            if (!list) {
                return 0;
            }
            const raw = toStringScratch(a[1]).toLowerCase();
            if (raw === 'all') {
                list.length = 0;
                return 0;
            }
            if (raw === 'last') {
                list.pop();
                return 0;
            }
            if (raw === 'random' || raw === 'any') {
                if (list.length) {
                    list.splice(Math.floor(Math.random() * list.length), 1);
                }
                return 0;
            }
            const idx = Math.round(toNumber(a[1])) - 1;
            if (idx >= 0 && idx < list.length) {
                list.splice(idx, 1);
            }
            return 0;
        },
        list_clear: (a, ctx) => {
            const list = ensureList(ctx, toStringScratch(a[0]));
            if (list) {
                list.length = 0;
            }
            return 0;
        },
        list_insert: (a, ctx) => {
            const list = ensureList(ctx, toStringScratch(a[0]));
            if (list) {
                let idx = Math.round(toNumber(a[1])) - 1;
                if (idx < 0) {
                    idx = 0;
                }
                if (idx > list.length) {
                    idx = list.length;
                }
                list.splice(idx, 0, toStringScratch(a[2]));
            }
            return 0;
        },
        list_replace: (a, ctx) => {
            const list = ensureList(ctx, toStringScratch(a[0]));
            if (!list) {
                return 0;
            }
            const raw = toStringScratch(a[1]).toLowerCase();
            let idx = Math.round(toNumber(a[1])) - 1;
            if (raw === 'last') {
                idx = list.length - 1;
            } else if (raw === 'random' || raw === 'any') {
                idx = Math.floor(Math.random() * list.length);
            }
            if (idx >= 0 && idx < list.length) {
                list[idx] = toStringScratch(a[2]);
            }
            return 0;
        },
        list_vis: () => 0,

        // ---- 运动 ----
        move: (a, ctx) => {
            const t = machine(ctx);
            if (!t || t.isStage) {
                return 0;
            }
            const steps = toNumber(a[0]);
            const dir = toNumber(t.direction);
            const rad = Math.PI * dir / 180;
            t.setXY(toNumber(t.x) + steps * Math.sin(rad), toNumber(t.y) + steps * Math.cos(rad));
            return 0;
        },
        turn: (a, ctx) => {
            const t = machine(ctx);
            if (!t || t.isStage) {
                return 0;
            }
            t.setDirection(toNumber(t.direction) + toNumber(a[0]));
            return 0;
        },
        point: (a, ctx) => {
            const t = machine(ctx);
            if (!t || t.isStage) {
                return 0;
            }
            t.setDirection(toNumber(a[0]));
            return 0;
        },
        goto_xy: (a, ctx) => {
            const t = machine(ctx);
            if (!t || t.isStage) {
                return 0;
            }
            t.setXY(toNumber(a[0]), toNumber(a[1]));
            return 0;
        },
        set_x: (a, ctx) => {
            const t = machine(ctx);
            if (t && !t.isStage) {
                t.setXY(toNumber(a[0]), toNumber(t.y));
            }
            return 0;
        },
        set_y: (a, ctx) => {
            const t = machine(ctx);
            if (t && !t.isStage) {
                t.setXY(toNumber(t.x), toNumber(a[0]));
            }
            return 0;
        },
        change_x: (a, ctx) => {
            const t = machine(ctx);
            if (t && !t.isStage) {
                t.setXY(toNumber(t.x) + toNumber(a[0]), toNumber(t.y));
            }
            return 0;
        },
        change_y: (a, ctx) => {
            const t = machine(ctx);
            if (t && !t.isStage) {
                t.setXY(toNumber(t.x), toNumber(t.y) + toNumber(a[0]));
            }
            return 0;
        },
        if_on_edge: (_a, ctx) => {
            const t = machine(ctx);
            if (!t || t.isStage) {
                return 0;
            }
            // 近似版边缘反弹：按舞台半宽半高判断，碰到边就夹回界内并镜像方向
            let halfW = toNumber(ctx.runtime.stageWidth) / 2 || 240;
            let halfH = toNumber(ctx.runtime.stageHeight) / 2 || 180;
            try {
                const b = t.getBounds?.();
                if (b && Number.isFinite(b.left) && Number.isFinite(b.right)) {
                    halfW = Math.max(halfW, Math.abs(b.right) + 1, Math.abs(b.left) + 1);
                }
            } catch {
                // ignore
            }
            let x = toNumber(t.x);
            let y = toNumber(t.y);
            let dir = toNumber(t.direction);
            if (x > halfW) {
                x = halfW;
                dir = wrapDirection(180 - dir);
            } else if (x < -halfW) {
                x = -halfW;
                dir = wrapDirection(180 - dir);
            }
            if (y > halfH) {
                y = halfH;
                dir = wrapDirection(-dir);
            } else if (y < -halfH) {
                y = -halfH;
                dir = wrapDirection(-dir);
            }
            if (x !== toNumber(t.x) || y !== toNumber(t.y) || dir !== toNumber(t.direction)) {
                t.setXY(x, y);
                t.setDirection(dir);
            }
            return 0;
        },
        set_rotation_style: (a, ctx) => {
            const t = machine(ctx);
            if (t && !t.isStage && typeof t.setRotationStyle === 'function') {
                t.setRotationStyle(toStringScratch(a[0]));
            }
            return 0;
        },
        point_towards: (a, ctx) => {
            const t = machine(ctx);
            if (!t || t.isStage) {
                return 0;
            }
            const pos = resolvePosition(ctx, a[0]);
            if (!pos) {
                return 0;
            }
            const dx = pos.x - toNumber(t.x);
            const dy = pos.y - toNumber(t.y);
            t.setDirection(90 - Math.atan2(dy, dx) * 180 / Math.PI);
            return 0;
        },
        goto: (a, ctx) => {
            const t = machine(ctx);
            if (!t || t.isStage) {
                return 0;
            }
            const pos = resolvePosition(ctx, a[0]);
            if (pos) {
                t.setXY(pos.x, pos.y);
            }
            return 0;
        },
        glide_to: (a, ctx) => {
            const t = machine(ctx);
            if (t && !t.isStage) {
                const pos = resolvePosition(ctx, a[1]);
                if (pos) {
                    t.setXY(pos.x, pos.y);
                }
            }
            return 0;
        },
        glide_xy: (a, ctx) => {
            const t = machine(ctx);
            if (t && !t.isStage) {
                t.setXY(toNumber(a[1]), toNumber(a[2]));
            }
            return 0;
        },
        xpos: (_a, ctx) => toNumber(machine(ctx)?.x),
        ypos: (_a, ctx) => toNumber(machine(ctx)?.y),
        direction: (_a, ctx) => toNumber(machine(ctx)?.direction),

        // ---- 外观 ----
        show: (_a, ctx) => {
            machine(ctx)?.setVisible?.(true);
            return 0;
        },
        hide: (_a, ctx) => {
            machine(ctx)?.setVisible?.(false);
            return 0;
        },
        set_size: (a, ctx) => {
            const t = machine(ctx);
            if (t && !t.isStage) {
                t.setSize(Math.max(5, Math.min(1000, toNumber(a[0]))));
            }
            return 0;
        },
        change_size: (a, ctx) => {
            const t = machine(ctx);
            if (t && !t.isStage) {
                t.setSize(Math.max(5, Math.min(1000, toNumber(t.size) + toNumber(a[0]))));
            }
            return 0;
        },
        size: (_a, ctx) => toNumber(machine(ctx)?.size) || 100,
        set_costume: (a, ctx) => {
            setCostumeOf(machine(ctx), a[0]);
            return 0;
        },
        next_costume: (_a, ctx) => {
            nextCostumeOf(machine(ctx));
            return 0;
        },
        costume_info: (a, ctx) => {
            const t = machine(ctx);
            const list = costumesOf(t);
            if (list.length === 0) {
                return '';
            }
            const cur = Math.min(Math.max(0, toNumber(t?.currentCostume)), list.length - 1);
            if (toStringScratch(a[0]) === 'name') {
                return String(list[cur]?.name ?? '');
            }
            return cur + 1;
        },
        set_backdrop: (a, ctx) => {
            const stage = stageOf(ctx);
            if (stage) {
                setCostumeOf(stage, a[0]);
            }
            return 0;
        },
        next_backdrop: (_a, ctx) => {
            const stage = stageOf(ctx);
            if (stage) {
                nextCostumeOf(stage);
            }
            return 0;
        },
        clear_effects: (_a, ctx) => {
            machine(ctx)?.clearEffects?.();
            return 0;
        },
        set_effect: (a, ctx) => {
            const t = machine(ctx);
            if (t && !t.isStage) {
                t.setEffect?.(toStringScratch(a[0]).toLowerCase(), toNumber(a[1]));
            }
            return 0;
        },
        change_effect: (a, ctx) => {
            const t = machine(ctx);
            if (t && !t.isStage) {
                const name = toStringScratch(a[0]).toLowerCase();
                const cur = toNumber(t.effects?.[name]);
                t.setEffect?.(name, cur + toNumber(a[1]));
            }
            return 0;
        },
        layer: (a, ctx) => {
            const t = machine(ctx);
            if (!t || t.isStage) {
                return 0;
            }
            const where = toStringScratch(a[0]).toLowerCase();
            if (where.includes('front') || where.includes('前')) {
                t.goToFront?.();
            } else {
                t.goToBack?.();
            }
            return 0;
        },
        change_layer: (a, ctx) => {
            const t = machine(ctx);
            if (!t || t.isStage) {
                return 0;
            }
            const n = Math.round(toNumber(a[0]));
            if (n > 0) {
                t.goForwardLayers?.(n);
            } else if (n < 0) {
                t.goBackwardLayers?.(-n);
            }
            return 0;
        },

        // ---- 说 / 想 ----
        say: (a, ctx) => {
            const t = machine(ctx);
            const kind = toStringScratch(a[1]) === 'think' ? 'think' : 'say';
            const text = toStringScratch(a[0]);
            if (t) {
                // looks 的对话气泡监听的是 'SAY' 事件（scratch3_looks.SAY_OR_THINK）
                ctx.runtime.emit('SAY', t, kind, text);
            }
            return 0;
        },

        // ---- 等待 ----
        wait: (a, ctx) => {
            const secs = toNumber(a[0]);
            if (!(secs > 0)) {
                ctx.waitDeadline.delete(ctx.tid);
                return 0;
            }
            const now = performance.now();
            let deadline = ctx.waitDeadline.get(ctx.tid);
            if (deadline === undefined) {
                deadline = now + secs * 1000;
                ctx.waitDeadline.set(ctx.tid, deadline);
            }
            if (now >= deadline) {
                ctx.waitDeadline.delete(ctx.tid);
                return 0;
            }
            return 1;
        },

        // ---- 侦测 / 计时 ----
        timer: (_a, ctx) => toNumber(ctx.runtime.ioDevices?.clock?.projectTimer?.()),
        reset_timer: (_a, ctx) => {
            ctx.runtime.ioDevices?.clock?.resetProjectTimer?.();
            return 0;
        },
        answer: () => '',
        key_pressed: (a, ctx) => {
            try {
                return Boolean(ctx.runtime.ioDevices?.keyboard?.getKeyIsDown?.(toStringScratch(a[0])));
            } catch {
                return false;
            }
        },
        ask: () => 0,

        // ---- 事件 / 流程 ----
        broadcast: (a, ctx) => {
            ctx.requestBroadcast(toStringScratch(a[0]));
            return 0;
        },
        stop_all: (_a, ctx) => {
            ctx.requestStopAll();
            return 0;
        },
        stop_other: (_a, ctx) => {
            ctx.requestStopOther();
            return 0;
        },

        // ---- 声音 / 画笔（v1 占位：不报错，静默跳过）----
        play_sound: () => 0,
        stop_sounds: () => 0,
        set_volume: () => 0,
        change_volume: () => 0,
        pen_clear: () => 0,
        pen_stamp: () => 0,
        pen_down: () => 0,
        pen_up: () => 0,
        pen_set_color: () => 0,
        pen_change_param: () => 0,
        pen_set_param: () => 0,
        pen_change_size: () => 0,
        pen_set_size: () => 0,

        // ---- Copper 原生：类型 / 字典 ----
        typeof: (a) => {
            const v = a[0];
            if (v === null || v === undefined) {
                return 'null';
            }
            if (Array.isArray(v)) {
                return 'list';
            }
            if (typeof v === 'string') {
                return dictOf(v) ? 'dict' : 'str';
            }
            if (typeof v === 'boolean') {
                return 'bool';
            }
            if (typeof v === 'number') {
                return Number.isInteger(v) ? 'int' : 'float';
            }
            return typeof v;
        },
        to_int: (a) => Math.trunc(toNumber(a[0])),
        to_float: (a) => toNumber(a[0]),
        to_str: (a) => toStringScratch(a[0]),
        dict_new: () => {
            const id = ++dictSeq;
            dicts.set(id, {});
            return `dict#${id}`;
        },
        dict_get: (a) => {
            const d = dictOf(a[0]);
            if (!d) {
                return '';
            }
            const v = d[toStringScratch(a[1])];
            return v === undefined ? '' : typeof v === 'boolean' ? v : v;
        },
        dict_has: (a) => {
            const d = dictOf(a[0]);
            return d ? Object.prototype.hasOwnProperty.call(d, toStringScratch(a[1])) : false;
        },
        dict_set: (a) => {
            const d = dictOf(a[0]);
            if (d) {
                d[toStringScratch(a[1])] = a[2];
            }
            return 0;
        },
        dict_delete: (a) => {
            const d = dictOf(a[0]);
            if (d) {
                delete d[toStringScratch(a[1])];
            }
            return 0;
        },
        dict_keys: (a) => {
            const d = dictOf(a[0]);
            return d ? Object.keys(d) : [];
        },
        dict_values: (a) => {
            const d = dictOf(a[0]);
            return d ? Object.values(d) : [];
        },
        dict_len: (a) => {
            const d = dictOf(a[0]);
            return d ? Object.keys(d).length : 0;
        },

        // ---- Copper 原生：指针与手动内存 ----
        ptr_alloc: (a) => {
            const id = ++copperMemSeq;
            copperMemory.set(id, a[0]);
            return `ptr#${id}`;
        },
        ptr_get: (a) => {
            const k = ptrKey(a[0]);
            if (k === null || !copperMemory.has(k)) {
                return '';
            }
            const v = copperMemory.get(k);
            return v === undefined || v === null ? '' : v;
        },
        ptr_set: (a) => {
            const k = ptrKey(a[0]);
            if (k !== null) {
                copperMemory.set(k, a[1]);
            }
            return 0;
        },
        ptr_offset: (a) => {
            const k = ptrKey(a[0]);
            if (k === null) {
                return '';
            }
            const next = k + Math.trunc(toNumber(a[1]));
            if (!copperMemory.has(next)) {
                copperMemory.set(next, '');
            }
            return `ptr#${next}`;
        },
        ptr_free: (a) => {
            const k = ptrKey(a[0]);
            if (k !== null) {
                copperMemory.delete(k);
            }
            return 0;
        },
        // ---- Copper 原生：类与对象 ----
        obj_new: (a) => {
            const id = ++copperObjSeq;
            copperObjects.set(id, {cls: toStringScratch(a[0]) || 'Object', fields: {}});
            return `obj#${id}`;
        },
        obj_get: (a) => {
            const o = objOf(a[0]);
            if (!o) {
                return '';
            }
            const v = o.fields[toStringScratch(a[1])];
            return v === undefined || v === null ? '' : v;
        },
        obj_set: (a) => {
            const o = objOf(a[0]);
            if (o) {
                o.fields[toStringScratch(a[1])] = a[2];
            }
            return 0;
        },
        obj_class: (a) => {
            const o = objOf(a[0]);
            return o ? o.cls : '';
        },

        // ---- 内置扩展积木（光照 / 粒子 / 物理 / 场景 / 地图 / 动画 / 输入）----
        // Copper 编译成 __h_ext("opcode", 参1, 参2…)：这里按扩展注册的参数表拼回 args 对象，
        // 直接调 VM 的 runtime._primitives[opcode](args, util)，让扩展也在 Copper 线程里执行。
        ext: (a, ctx) => callExtensionOp(ctx, a, warned)
    };

    return (name: string, args: unknown[]): unknown => {
        // 标准库 / COGame 的浏览器宿主实现，不依赖当前 Scratch 线程上下文。
        if (name.startsWith('__std__')) {
            return handleStdlibCall(name, args ?? []);
        }
        const key = name.startsWith('__h_') ? name.slice(4) : name;
        const fn = handlers[key];
        if (!fn) {
            if (!warned.has(key)) {
                warned.add(key);
                console.warn(`[copper] 未知宿主函数 ${name}`);
            }
            return null;
        }
        const ctx = getCtx();
        if (!ctx) {
            return null;
        }
        return fn(args ?? [], ctx);
    };
}