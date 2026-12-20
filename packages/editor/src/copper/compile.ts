/**
 * 积木树 → Copper 源码 编译器。
 *
 * 一个角色（或舞台）的全部脚本编成**一份** Copper 源码：
 *   - 每个帽子脚本编成一个状态机函数 `__script_k()`：
 *         int __pc = -2
 *         function __script_k()
 *             if (__pc == -2)
 *                 __pc = <入口状态>
 *             while (true)
 *                 if (__pc == 12)
 *                     ...一段语句...
 *                 if (__pc == 13)
 *                     ...
 *             return 0
 *     可挂起的积木（等待、说几秒…）在宿主返回「还得等」时执行 `__pc = 本状态; return 0`，
 *     调用方下一帧再调同一个函数，从 `__pc` 接着跑。`__pc == -1` 表示脚本已结束。
 *   - 自制积木编成普通 Copper 函数 `__p_0(a0, a1)`；调用直接 `__p_0(x, y)`。
 *   - 所有舞台动作、变量、查询都走宿主函数 `__h_xxx(...)`，由 host.ts 用 VM 的 target 方法实现。
 *
 * 状态编号在一份源码里全局唯一（多个脚本函数共用一个 `__pc`，一条 wasm 线程只跑一个函数）。
 */

import {STDLIB_BY_TYPE} from '../blocks/copperStdlib';

type AnyBlock = {
    id: string;
    opcode: string;
    next?: string | null;
    parent?: string | null;
    topLevel?: boolean;
    inputs?: Record<string, {name?: string; block?: string | null; shadow?: string | null}>;
    fields?: Record<string, {name?: string; value: string; id?: string}>;
    mutation?: Record<string, string>;
    shadow?: boolean;
};

export interface CompiledHat {
    /** 入口函数名，如 `__script_0` */
    fn: string;
    opcode: string;
    /** 帽子上的字段（广播名、按键名等），用来匹配 startHats 的 matchFields */
    fields: Record<string, string>;
}

export interface CompiledVar {
    id: string;
    name: string;
    /** Copper 里的全局变量标识符 */
    global: string;
    isList: boolean;
}

export interface CompileResult {
    source: string;
    hats: CompiledHat[];
    errors: string[];
    /** 有可挂起积木的自制积木，v1 暂不支持（在自定义积木里等待） */
    warnings: string[];
    extOps: string[];
    /** 本 target 用到的变量表（编译成 Copper 全局变量，运行时按它和 VM 双向同步） */
    vars: CompiledVar[];
}

interface FnInfo {
    name: string;
    params: string[];
    owned: number[];
    isMachine: boolean;
    entry?: number;
    body?: string[];
}

export function escapeCopperString(value: string): string {
    let out = '"';
    for (const ch of String(value)) {
        switch (ch) {
        case '\\': out += '\\\\'; break;
        case '"': out += '\\"'; break;
        case '\n': out += '\\n'; break;
        case '\r': out += '\\r'; break;
        case '\t': out += '\\t'; break;
        case '{': out += '\\{'; break;
        case '}': out += '\\}'; break;
        default:
            if (ch.charCodeAt(0) < 32) {
                out += ' ';
            } else {
                out += ch;
            }
        }
    }
    return `${out}"`;
}

const sanitizeId = (id: string): string => `b_${String(id).replace(/[^A-Za-z0-9_]/g, '_')}`;

/** 类名 / 字段名 / 方法名 → Copper 合法标识符（保留中文等 Unicode 字母数字） */
const copperIdent = (raw: unknown, fallback: string): string => {
    let s = String(raw ?? '').trim().replace(/[^\p{L}\p{N}_$]/gu, '_');
    if (!s) {
        s = fallback;
    }
    if (/^[0-9]/.test(s)) {
        s = `_${s}`;
    }
    return s;
};

/** Scratch 变量 id → Copper 全局变量标识符 */
const varGlobal = (id: string): string => `__v_${String(id).replace(/[^A-Za-z0-9_]/g, '_')}`;

/** 取一个变量在当前作用域里的 Copper 引用（闭包局部名优先，否则是全局变量） */
function varRef(ctx: Ctx, id: string): string {
    return ctx.localVars.get(id) ?? varGlobal(id);
}

class Builder {
    states: string[][] = [];
    fns: FnInfo[] = [];
    globals: string[] = [];
    cur: FnInfo | null = null;

    newFn(name: string, params: string[], isMachine: boolean): FnInfo {
        const fn: FnInfo = {name, params, owned: [], isMachine};
        this.fns.push(fn);
        return fn;
    }

    use(fn: FnInfo): void {
        this.cur = fn;
    }

    newState(): number {
        const id = this.states.length;
        this.states.push([]);
        if (this.cur) {
            this.cur.owned.push(id);
        }
        return id;
    }

    add(state: number, code: string): void {
        this.states[state].push(code);
    }
}

interface ProcInfo {
    fn: string;
    argIds: string[];
    argNames: string[];
}

/** 扩展积木（光照 / 粒子 / 物理 / 场景 / 地图 / 动画 / 输入）的参数表：由 runtime.ts 从 VM 的 _blockInfo 灌进来。 */
export interface ExtArgDef {
    name: string;
    kind: 'input' | 'field';
}
export interface ExtBlockSchema {
    args: ExtArgDef[];
    /** true = 报告式子积木（圆/六边形），false = 语句积木 */
    reporter: boolean;
}
const extSchemas = new Map<string, ExtBlockSchema>();

export function setExtensionSchemas(map: Map<string, ExtBlockSchema>): void {
    extSchemas.clear();
    for (const [k, v] of map) {
        extSchemas.set(k, v);
    }
}

/** 把扩展积木编译成 `__h_ext("opcode", 参1, 参2…)`：语句与表达式共用。 */
function compileExtCall(ctx: Ctx, block: AnyBlock, schema: ExtBlockSchema, op = block.opcode): string {
    const args = schema.args.map((def) => {
        if (def.kind === 'input') {
            return input(ctx, block, def.name, '""');
        }
        return escapeCopperString(fieldValue(block, def.name));
    });
    ctx.extOps.add(op);
    return `__h_ext(${escapeCopperString(op)}${args.length ? ', ' + args.join(', ') : ''})`;
}

interface Ctx {
    blocks: Record<string, AnyBlock>;
    b: Builder;
    fn: FnInfo;
    errors: string[];
    warnings: string[];
    procs: Map<string, ProcInfo>;
    /** 形参名 → 生成的参数变量名（a0、a1…） */
    argMap: Map<string, string>;
    /** 闭包 / 高阶函数作用域里的局部名：变量 id → Copper 标识符 */
    localVars: Map<string, string>;
    counters: Set<string>;
    /** 这次编译用到的扩展 opcode（写进编译结果，方便宿主/调试） */
    extOps: Set<string>;
}

interface Ctrl {
    breakTo?: number;
    continueTo?: number;
}

const HAT_OPCODES = new Set([
    'event_whenflagclicked',
    'event_whenbroadcastreceived',
    'event_whenthisspriteclicked',
    'event_whenstageclicked',
    'event_whenkeypressed',
    'event_whenbackdropswitchesto',
    'event_whengreaterthan',
    'control_start_as_clone',
    // Copper 原生事件帽子
    'copper_event_when_flag',
    'copper_event_when_broadcast',
    'copper_event_when_sprite_click',
    'copper_event_when_stage_click',
    'copper_event_when_key',
    'copper_screen_when_switch'
]);

const isHat = (block: AnyBlock): boolean => HAT_OPCODES.has(block.opcode);

/** 编译一个 target 的全部脚本。 */
export function compileTarget(target: unknown): CompileResult {
    const t = target as {
        blocks?: {_blocks?: Record<string, AnyBlock>};
        isStage?: boolean;
        getName?: () => string;
        variables?: Map<string, {name: string; type?: string; value?: unknown}>;
        runtime?: {getTargetForStage?: () => {variables?: Map<string, {name: string; type?: string}>} | null};
    };
    const blocks = t?.blocks?._blocks ?? {};
    const b = new Builder();
    const errors: string[] = [];
    const warnings: string[] = [];
    const hats: CompiledHat[] = [];
    const extOps = new Set<string>();
    const procs = new Map<string, ProcInfo>();

    // ---- 收集变量：全部编译成真正的 Copper 全局变量 ----
    const varDefs = new Map<string, CompiledVar>();
    const addVar = (id: string, name: string, isList: boolean): void => {
        if (!id) {
            return;
        }
        const existing = varDefs.get(id);
        if (existing) {
            if (isList) {
                existing.isList = true;
            }
            if (name && !existing.name) {
                existing.name = name;
            }
            return;
        }
        varDefs.set(id, {id, name: name || id, global: varGlobal(id), isList});
    };
    try {
        const stage = t?.runtime?.getTargetForStage?.();
        for (const map of [stage?.variables, t?.variables]) {
            if (!map) {
                continue;
            }
            for (const [vid, v] of map) {
                addVar(vid, v?.name ?? vid, v?.type === 'list');
            }
        }
    } catch {
        // 拿不到 VM 变量表也不影响：下面扫积木字段兜底
    }
    for (const block of Object.values(blocks)) {
        if (!block?.fields) {
            continue;
        }
        for (const [fname, f] of Object.entries(block.fields)) {
            if ((fname === 'VARIABLE' || fname === 'LIST') && f?.id) {
                addVar(f.id, f.value ?? f.id, fname === 'LIST' || block.opcode.startsWith('data_list'));
            }
        }
    }

    // ---- 编译顶层「定义类」积木为真正的 Copper class ----
    const classLines: string[] = [];
    const classDummyFn: FnInfo = {name: '__class', params: [], owned: [], isMachine: false};
    for (const id of Object.keys(blocks)) {
        const def = blocks[id];
        if (!def || def.opcode !== 'copper_class_def' || !def.topLevel) {
            continue;
        }
        const clsName = copperIdent(fieldValue(def, 'CLASS_NAME'), 'MyClass');
        const parent = String(fieldValue(def, 'PARENT') ?? '').trim();
        const cls: string[] = [`class ${clsName}${parent ? ` extends ${copperIdent(parent, 'Base')}` : ''}`];
        const clsCtx: Ctx = {
            blocks, b, fn: classDummyFn, errors, warnings, procs,
            argMap: new Map(), localVars: new Map(), counters: new Set(), extOps
        };
        let memberId = def.inputs?.SUBSTACK?.block ?? null;
        let guard = 0;
        let members = 0;
        while (memberId && guard++ < 2000) {
            const member = blocks[memberId];
            if (!member) {
                break;
            }
            if (member.opcode === 'copper_class_field') {
                const fname = copperIdent(fieldValue(member, 'FIELD'), `field${members}`);
                const val = input(clsCtx, member, 'VALUE', '""');
                cls.push(`    ${fname} = ${val}`);
                members += 1;
            } else if (member.opcode === 'copper_method_def') {
                const mname = copperIdent(fieldValue(member, 'METHOD'), `method${members}`);
                const rawParams = String(fieldValue(member, 'PARAMS') ?? '').trim();
                const paramNames = rawParams
                    ? rawParams.split(/[,，]/).map((x) => x.trim()).filter(Boolean)
                    : [];
                const argMap = new Map<string, string>();
                paramNames.forEach((p, i) => argMap.set(p, `p${i}`));
                cls.push(`    function ${mname}(${paramNames.map((_, i) => `p${i}`).join(', ')})`);
                const methodCtx: Ctx = {
                    blocks, b, fn: classDummyFn, errors, warnings, procs,
                    argMap, localVars: new Map(), counters: new Set(), extOps
                };
                const subLines: string[] = [];
                emitPlain(subLines, member.inputs?.SUBSTACK?.block ?? null, methodCtx, 2);
                cls.push(...(subLines.length ? subLines : ['        __h_nop()']));
                members += 1;
            } else {
                warnings.push(`类「${clsName}」里有个不是字段/方法的积木 ${member.opcode}，已忽略`);
            }
            memberId = member.next ?? null;
        }
        if (members === 0) {
            cls.push('    __empty = 0');
        }
        classLines.push(cls.join('\n'));
    }

    // ---- 先扫一遍自制积木定义，编号 ----
    let procIndex = 0;
    for (const id of Object.keys(blocks)) {
        const block = blocks[id];
        if (!block || block.opcode !== 'procedures_definition' || !block.topLevel) {
            continue;
        }
        const protoId = block.inputs?.custom_block?.block ?? block.inputs?.custom_block?.shadow ?? null;
        const proto = protoId ? blocks[protoId] : null;
        if (!proto || !proto.mutation) {
            continue;
        }
        let argIds: string[] = [];
        let argNames: string[] = [];
        let proccode = '';
        try {
            proccode = JSON.parse(proto.mutation.proccode ?? '""');
            argIds = JSON.parse(proto.mutation.argumentids ?? '[]');
            argNames = JSON.parse(proto.mutation.argumentnames ?? '[]');
        } catch {
            continue;
        }
        procs.set(proccode, {fn: `__p_${procIndex++}`, argIds, argNames});
    }

    // ---- 编译每个自制积木（普通函数，v1 不支持在内部等待）----
    for (const id of Object.keys(blocks)) {
        const def = blocks[id];
        if (!def || def.opcode !== 'procedures_definition' || !def.topLevel) {
            continue;
        }
        const protoId = def.inputs?.custom_block?.block ?? def.inputs?.custom_block?.shadow ?? null;
        const proto = protoId ? blocks[protoId] : null;
        if (!proto || !proto.mutation) {
            continue;
        }
        let proccode = '';
        let argNames: string[] = [];
        try {
            proccode = JSON.parse(proto.mutation.proccode ?? '""');
            argNames = JSON.parse(proto.mutation.argumentnames ?? '[]');
        } catch {
            continue;
        }
        const info = procs.get(proccode);
        if (!info) {
            continue;
        }
        const fn = b.newFn(info.fn, argNames.map((_, i) => `a${i}`), false);
        fn.body = [];
        const argMap = new Map<string, string>();
        argNames.forEach((n, i) => argMap.set(n, `a${i}`));
        const ctx: Ctx = {
            blocks, b, fn, errors, warnings, procs, argMap, localVars: new Map(), counters: new Set(), extOps
        };
        b.use(fn);
        try {
            emitPlain(fn.body, def.next ?? null, ctx, 0);
            // 有返回值的自制积木必须始终有返回值；没有显式 return 时回退 0。
            fn.body.push('    return 0');
        } catch (e) {
            errors.push(`自制积木「${proccode}」编译异常：${String(e)}`);
        }
        b.cur = null;
    }

    // ---- 编译每个帽子脚本 ----
    let hatIndex = 0;
    for (const id of Object.keys(blocks)) {
        const hat = blocks[id];
        if (!hat || !hat.topLevel || !isHat(hat)) {
            continue;
        }
        const fn = b.newFn(`__script_${hatIndex++}`, [], true);
        b.use(fn);
        const end = b.newState();
        b.add(end, '__pc = -1');
        b.add(end, 'return 0');
        const ctx: Ctx = {
            blocks, b, fn, errors, warnings, procs, argMap: new Map(), localVars: new Map(), counters: new Set(), extOps
        };
        fn.entry = compileChain(ctx, hat.next ?? null, end, {});
        b.cur = null;
        const fields: Record<string, string> = {};
        if (hat.fields) {
            for (const key of ['BROADCAST_OPTION', 'KEY_OPTION', 'BACKDROP', 'WHENGREATER']) {
                if (hat.fields[key]) {
                    fields[key] = hat.fields[key].value;
                }
            }
        }
        hats.push({fn: fn.name, opcode: normalizeOp(hat.opcode), fields});
    }

    // ---- 组装源码 ----
    const lines: string[] = [];
    lines.push('int __pc = -2');
    // Copper 原生指针 / 对象辅助函数（真 alloc/free 与真字典对象）
    lines.push('function __ptr_new(v)');
    lines.push('    ptr p = alloc(1)');
    lines.push('    *p = v');
    lines.push('    return p');
    lines.push('function __ptr_set(p, v)');
    lines.push('    *p = v');
    lines.push('    return 0');
    lines.push('function __ptr_free(p)');
    lines.push('    free(p)');
    lines.push('    return 0');
    lines.push('function __obj_new(cls)');
    lines.push('    return {"__class": cls}');
    lines.push('function __obj_set(o, k, v)');
    lines.push('    o[k] = v');
    lines.push('    return 0');
    lines.push('function __obj_get(o, k)');
    lines.push('    if (dictin(o, k))');
    lines.push('        return o[k]');
    lines.push('    return ""');
    lines.push('function __list_item(l, i)');
    lines.push('    int k = __h_num(i) - 1');
    lines.push('    if (k < 0 || k >= len(l))');
    lines.push('        return ""');
    lines.push('    return l[k]');
    lines.push('function __list_index(l, x)');
    lines.push('    int k = 0');
    lines.push('    while (k < len(l))');
    lines.push('        if (eq(l[k], x))');
    lines.push('            return k + 1');
    lines.push('        k += 1');
    lines.push('    return 0');
    lines.push('function __list_contain(l, x)');
    lines.push('    return (__list_index(l, x) > 0)');
    lines.push('function __list_count(l, x)');
    lines.push('    int k = 0');
    lines.push('    int n = 0');
    lines.push('    while (k < len(l))');
    lines.push('        if (eq(l[k], x))');
    lines.push('            n += 1');
    lines.push('        k += 1');
    lines.push('    return n');
    lines.push('function __list_add(l, x)');
    lines.push('    l.push(x)');
    lines.push('    return 0');
    lines.push('function __list_clear(l)');
    lines.push('    l.clear()');
    lines.push('    return 0');
    lines.push('function __list_del(l, i)');
    lines.push('    if (eq(str(i), "all"))');
    lines.push('        l.clear()');
    lines.push('        return 0');
    lines.push('    if (eq(str(i), "last"))');
    lines.push('        l.pop()');
    lines.push('        return 0');
    lines.push('    int k = __h_num(i) - 1');
    lines.push('    if (k >= 0 && k < len(l))');
    lines.push('        l.remove(k)');
    lines.push('    return 0');
    lines.push('function __list_insert(l, i, x)');
    lines.push('    int k = __h_num(i) - 1');
    lines.push('    if (k < 0)');
    lines.push('        k = 0');
    lines.push('    if (k > len(l))');
    lines.push('        k = len(l)');
    lines.push('    l.insert(k, x)');
    lines.push('    return 0');
    lines.push('function __list_set(l, i, x)');
    lines.push('    if (eq(str(i), "last"))');
    lines.push('        if (len(l) > 0)');
    lines.push('            l[len(l) - 1] = x');
    lines.push('        return 0');
    lines.push('    int k = __h_num(i) - 1');
    lines.push('    if (k >= 0 && k < len(l))');
    lines.push('        l[k] = x');
    lines.push('    return 0');
    lines.push('function __obj_class(o)');
    lines.push('    return __obj_get(o, "__class")');
    lines.push('function __obj_fields(o)');
    lines.push('    list out = []');
    lines.push('    for k in dictallkey(o)');
    lines.push('        if (!eq(k, "__class"))');
    lines.push('            out.push(k)');
    lines.push('    return out');
    lines.push('function __dict_new()');
    lines.push('    dict d = {}');
    lines.push('    return d');
    lines.push('function __dict_get(d, k)');
    lines.push('    if (dictin(d, k))');
    lines.push('        return d[k]');
    lines.push('    return ""');
    lines.push('function __dict_set(d, k, v)');
    lines.push('    d[k] = v');
    lines.push('    return 0');
    lines.push('function __dict_del(d, k)');
    lines.push('    d.remove(k)');
    lines.push('    return 0');
    lines.push('');
    // 把 VM 变量声明成真正的 Copper 全局变量
    for (const v of varDefs.values()) {
        lines.push(v.isList ? `list ${v.global} = []` : `${v.global} = ""`);
    }
    for (const g of b.globals) {
        lines.push(g);
    }
    if (classLines.length) {
        lines.push('');
        for (const cls of classLines) {
            lines.push(cls);
            lines.push('');
        }
    }
    lines.push('');
    for (const fn of b.fns) {
        if (fn.isMachine) {
            continue;
        }
        lines.push(`function ${fn.name}(${fn.params.join(', ')})`);
        for (const chunk of fn.body ?? []) {
            for (const l of chunk.split('\n')) {
                lines.push(`    ${l}`);
            }
        }
        lines.push('    return 0');
        lines.push('');
    }
    for (const fn of b.fns) {
        if (!fn.isMachine) {
            continue;
        }
        lines.push(`function ${fn.name}()`);
        lines.push(`    if (__pc == -2)`);
        lines.push(`        __pc = ${fn.entry ?? -1}`);
        lines.push('    while (true)');
        for (const sid of fn.owned) {
            lines.push(`        if (__pc == ${sid})`);
            for (const chunk of b.states[sid]) {
                for (const l of chunk.split('\n')) {
                    lines.push(`            ${l}`);
                }
            }
            lines.push('');
        }
        lines.push('        return 0');
        lines.push('    return 0');
        lines.push('');
    }

    return {source: lines.join('\n'), hats, errors, warnings, extOps: [...extOps], vars: [...varDefs.values()]};
}

/** 编译一条语句链；返回进入这条链的状态号。 */
function compileChain(ctx: Ctx, blockId: string | null, next: number, ctrl: Ctrl): number {
    if (!blockId) {
        return next;
    }
    const block = ctx.blocks[blockId];
    if (!block) {
        return next;
    }
    if (block.shadow) {
        return compileChain(ctx, block.next ?? null, next, ctrl);
    }
    // 先把这条链后面的积木编完，拿到「下个状态的入口」，再把当前积木接上去
    const after = compileChain(ctx, block.next ?? null, next, ctrl);
    return compileStatement(ctx, block, after, ctrl);
}

function simple(ctx: Ctx, code: string, next: number): number {
    const s = ctx.b.newState();
    if (code) {
        ctx.b.add(s, code);
    }
    ctx.b.add(s, `__pc = ${next}`);
    ctx.b.add(s, 'continue');
    return s;
}

/** 生成「调用宿主函数」的一行 */
const host = (name: string, args: string[] = []): string => `__h_${name}(${args.join(', ')})`;

/** 把一个积木的输入编成表达式；缺输入时给默认表达式 */
function input(ctx: Ctx, block: AnyBlock, name: string, fallback: string): string {
    const inp = block.inputs?.[name];
    if (!inp) {
        return fallback;
    }
    const id = inp.block ?? inp.shadow ?? null;
    if (!id) {
        return fallback;
    }
    const value = expr(ctx, id);
    return value ?? fallback;
}

/** 取可选参数：只有用户真的接了值/影子块才算一个参数 */
function presentArgs(ctx: Ctx, block: AnyBlock, names: string[]): string[] {
    const out: string[] = [];
    for (const n of names) {
        const inp = block.inputs?.[n];
        const bid = inp?.block ?? inp?.shadow ?? null;
        if (bid) {
            out.push(expr(ctx, bid) ?? '""');
        }
    }
    return out;
}

/** 数值表达式：保证是数字 */
const num = (e: string): string => `__h_num(${e})`;
/** 真假表达式：保证是 Copper 布尔值 */
const truthy = (e: string): string => `(__h_truthy(${e}) == 1)`;

function fieldValue(block: AnyBlock, name: string): string {
    return block.fields?.[name]?.value ?? '';
}

function fieldId(block: AnyBlock, name: string): string {
    const f = block.fields?.[name];
    return f?.id ?? f?.value ?? '';
}

/**
 * Copper 原生积木 opcode → 编译器内部实现。
 * 积木栏里只有 copper_* 这一套原生外观；旧 Scratch opcode 仍保留在映射表里，
 * 这样以前保存的旧作品也能照常编译运行。
 */
const COPPER_ALIASES: Record<string, string> = {
    copper_if: 'control_if',
    copper_if_else: 'control_if_else',
    copper_while: 'control_while',
    copper_until: 'control_repeat_until',
    copper_repeat: 'control_repeat',
    copper_forever: 'control_forever',
    copper_wait: 'control_wait',
    copper_wait_until: 'control_wait_until',
    copper_break: 'control_break',
    copper_continue: 'control_continue',
    copper_stop: 'control_stop',
    copper_add: 'operator_add',
    copper_subtract: 'operator_subtract',
    copper_multiply: 'operator_multiply',
    copper_divide: 'operator_divide',
    copper_mod: 'operator_mod',
    copper_round: 'operator_round',
    copper_mathop: 'operator_mathop',
    copper_random: 'operator_random',
    copper_gt: 'operator_gt',
    copper_lt: 'operator_lt',
    copper_equals: 'operator_equals',
    copper_and: 'operator_and',
    copper_or: 'operator_or',
    copper_not: 'operator_not',
    copper_join: 'operator_join',
    copper_letter_of: 'operator_letter_of',
    copper_length: 'operator_length',
    copper_contains: 'operator_contains',
    // 变量 / 列表分类的原生积木
    copper_var: 'data_variable',
    copper_var_set: 'data_setvariableto',
    copper_var_change: 'data_changevariableby',
    copper_var_show: 'data_showvariable',
    copper_var_hide: 'data_hidevariable',
    copper_list: 'data_listcontents',
    copper_list_add: 'data_addtolist',
    copper_list_delete: 'data_deleteoflist',
    copper_list_clear: 'data_deletealloflist',
    copper_list_insert: 'data_insertatlist',
    copper_list_replace: 'data_replaceitemoflist',
    copper_list_get: 'data_itemoflist',
    copper_list_index: 'data_itemnumoflist',
    copper_list_length: 'data_lengthoflist',
    copper_list_has: 'data_listcontainsitem',
    copper_list_count: 'data_itemcountinlist',
    copper_list_show: 'data_showlist',
    copper_list_hide: 'data_hidelist',
    // 事件 / 运动 / 外观 / 侦测：积木栏里全部是 copper_* 原生积木，编译时归到同一套 Copper 宿主调用
    copper_event_when_flag: 'event_whenflagclicked',
    copper_event_when_key: 'event_whenkeypressed',
    copper_event_when_sprite_click: 'event_whenthisspriteclicked',
    copper_event_when_stage_click: 'event_whenstageclicked',
    copper_event_when_broadcast: 'event_whenbroadcastreceived',
    copper_event_broadcast: 'event_broadcast',
    copper_event_broadcast_wait: 'event_broadcastandwait',
    copper_motion_move: 'motion_movesteps',
    copper_motion_turn_right: 'motion_turnright',
    copper_motion_turn_left: 'motion_turnleft',
    copper_motion_point: 'motion_pointindirection',
    copper_motion_point_towards: 'motion_pointtowards',
    copper_motion_goto_xy: 'motion_gotoxy',
    copper_motion_goto: 'motion_goto',
    copper_motion_glide_to: 'motion_glideto',
    copper_motion_glide_xy: 'motion_glidesecstoxy',
    copper_motion_set_x: 'motion_setx',
    copper_motion_change_x: 'motion_changexby',
    copper_motion_set_y: 'motion_sety',
    copper_motion_change_y: 'motion_changeyby',
    copper_motion_bounce: 'motion_ifonedgebounce',
    copper_motion_rotation_style: 'motion_setrotationstyle',
    copper_motion_x: 'motion_xposition',
    copper_motion_y: 'motion_yposition',
    copper_motion_direction: 'motion_direction',
    copper_looks_say: 'looks_say',
    copper_looks_say_for: 'looks_sayforsecs',
    copper_looks_think: 'looks_think',
    copper_looks_think_for: 'looks_thinkforsecs',
    copper_looks_show: 'looks_show',
    copper_looks_hide: 'looks_hide',
    copper_looks_switch_costume: 'looks_switchcostumeto',
    copper_looks_next_costume: 'looks_nextcostume',
    copper_looks_switch_backdrop: 'looks_switchbackdropto',
    copper_looks_next_backdrop: 'looks_nextbackdrop',
    copper_looks_set_size: 'looks_setsizeto',
    copper_looks_change_size: 'looks_changesizeby',
    copper_looks_set_effect: 'looks_seteffectto',
    copper_looks_change_effect: 'looks_changeeffectby',
    copper_looks_clear_effects: 'looks_cleargraphiceffects',
    copper_looks_layer: 'looks_gotofrontback',
    copper_looks_layer_by: 'looks_goforwardbackwardlayers',
    copper_looks_costume_info: 'looks_costumenumbername',
    copper_looks_size: 'looks_size',
    copper_sense_key: 'sensing_keypressed',
    copper_sense_timer: 'sensing_timer',
    copper_sense_reset_timer: 'sensing_resettimer',
    // 屏幕（第几屏）→ 已有的多场景原语
    copper_screen_when_switch: 'gandiScene_whenSceneStarts',
    copper_screen_switch: 'gandiScene_switchTo',
    copper_screen_is_current: 'gandiScene_isCurrent'
};

const normalizeOp = (op: string): string => COPPER_ALIASES[op] ?? op;

/** 条件分支数（1 + 否则如果条数）。mutation 优先，老作品没有 mutation 就按 input 推断。 */
function ifBranchCount(block: AnyBlock): number {
    const raw = block.mutation?.elif;
    const elif = typeof raw === 'string' ? parseInt(raw, 10) : Number(raw);
    if (Number.isFinite(elif) && elif >= 0) {
        return Math.max(1, Math.min(65, elif + 1));
    }
    let count = 1;
    while (count < 65 && (block.inputs?.[`CONDITION${count + 1}`] || block.inputs?.[`SUBSTACK${count + 2}`])) {
        count++;
    }
    return count;
}

function ifConditionName(index: number): string {
    return index <= 1 ? 'CONDITION' : `CONDITION${index}`;
}

function ifBranchName(index: number): string {
    return index <= 1 ? 'SUBSTACK' : `SUBSTACK${index + 1}`;
}

function ifHasElseBranch(block: AnyBlock, op: string): boolean {
    const flag = block.mutation?.else;
    if (flag !== undefined && String(flag) === 'true') return true;
    if (flag !== undefined && String(flag) === 'false') return false;
    return Boolean(block.inputs?.SUBSTACK2) || op === 'control_if_else' || ifBranchCount(block) > 1;
}

/** 把标准库积木的默认值写成合法的 Copper 表达式。 */
function stdFallbackExpr(fallback: string): string {
    const s = fallback.trim();
    if (s === '') return '""';
    if (s === 'true' || s === 'false' || s === 'null') return s;
    if (/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s)) return s;
    if (fallback === '""') return fallback;
    return JSON.stringify(fallback);
}

/** 生成 `库.函数(参数…)` 调用源码。 */
function stdCallCode(ctx: Ctx, block: AnyBlock, spec: (typeof STDLIB_BY_TYPE)[string]): string {
    const args = (spec.args ?? []).map(([, fallback], i) => {
        const name = `ARG${i + 1}`;
        const inp = block.inputs?.[name];
        if (inp && (inp.block || inp.shadow)) {
            return input(ctx, block, name, stdFallbackExpr(fallback));
        }
        return stdFallbackExpr(fallback);
    });
    return `${spec.ns}.${spec.fn}(${args.join(', ')})`;
}

/** 编译表达式；无法识别的报告块返回 null */
function expr(ctx: Ctx, id: string | null | undefined): string | null {
    if (!id) {
        return null;
    }
    const block = ctx.blocks[id];
    if (!block) {
        return null;
    }
    const op = normalizeOp(block.opcode);
    // 影子块：数字/文本字面量走下面的分支；其余影子块（各类下拉菜单）取第一个字段的值当字符串
    if (block.shadow && !op.startsWith('math_') && op !== 'text' && op !== 'event_broadcast_menu') {
        const first = block.fields ? Object.values(block.fields)[0] : undefined;
        return first ? escapeCopperString(first.value) : '""';
    }
    switch (op) {
    // ---- 字面量 ----
    case 'math_number':
    case 'math_integer':
    case 'math_whole_number':
    case 'math_positive_number':
    case 'math_angle':
    case 'math_negative_number': {
        const n = Number(fieldValue(block, 'NUM'));
        if (!Number.isFinite(n)) {
            return '0';
        }
        return String(n);
    }
    case 'text':
        return escapeCopperString(fieldValue(block, 'TEXT'));

    // ---- 变量 / 列表 ----
    case 'data_variable':
        return varRef(ctx, fieldId(block, 'VARIABLE'));
    case 'data_listcontents':
        return varRef(ctx, fieldId(block, 'LIST'));
    case 'data_itemoflist':
        return `__list_item(${varRef(ctx, fieldId(block, 'LIST'))}, ${input(ctx, block, 'INDEX', '1')})`;
    case 'data_itemnumoflist':
        return `__list_index(${varRef(ctx, fieldId(block, 'LIST'))}, ${input(ctx, block, 'ITEM', '""')})`;
    case 'data_lengthoflist':
        return `len(${varRef(ctx, fieldId(block, 'LIST'))})`;
    case 'data_listcontainsitem':
        return `__list_contain(${varRef(ctx, fieldId(block, 'LIST'))}, ${input(ctx, block, 'ITEM', '""')})`;
    case 'data_itemcountinlist':
        return `__list_count(${varRef(ctx, fieldId(block, 'LIST'))}, ${input(ctx, block, 'ITEM', '""')})`;

    // ---- 运算 ----
    case 'operator_add':
        return `(${num(input(ctx, block, 'NUM1', '0'))} + ${num(input(ctx, block, 'NUM2', '0'))})`;
    case 'operator_subtract':
        return `(${num(input(ctx, block, 'NUM1', '0'))} - ${num(input(ctx, block, 'NUM2', '0'))})`;
    case 'operator_multiply':
        return `(${num(input(ctx, block, 'NUM1', '0'))} * ${num(input(ctx, block, 'NUM2', '0'))})`;
    case 'operator_divide':
        return `(${num(input(ctx, block, 'NUM1', '0'))} / ${num(input(ctx, block, 'NUM2', '0'))})`;
    case 'operator_mod':
    case 'operator_modulus':
        return `mod(${num(input(ctx, block, 'NUM1', '0'))}, ${num(input(ctx, block, 'NUM2', '0'))})`;
    case 'operator_round':
        return `round(${num(input(ctx, block, 'NUM', '0'))})`;
    case 'operator_mathop': {
        // Scratch 下拉数学函数直接换成 Copper 内建函数。
        const which = fieldValue(block, 'OPERATOR') || 'abs';
        const x = num(input(ctx, block, 'NUM', '0'));
        switch (which) {
        case 'abs': return `abs(${x})`;
        case 'floor': return `floor(${x})`;
        case 'ceiling': return `ceil(${x})`;
        case 'sqrt': return `sqrt(${x})`;
        case 'sin': return `sin(${x})`;
        case 'cos': return `cos(${x})`;
        case 'tan': return `tan(${x})`;
        case 'asin': return `asin(${x})`;
        case 'acos': return `acos(${x})`;
        case 'atan': return `atan(${x})`;
        case 'ln': return `log(${x})`;
        case 'log': return `(log(${x}) / log(10))`;
        case 'e ^': return `exp(${x})`;
        case '10 ^': return `pow(10, ${x})`;
        default: return `abs(${x})`;
        }
    }
    case 'operator_random':
        return host('rand', [input(ctx, block, 'FROM', '0'), input(ctx, block, 'TO', '0')]);
    case 'operator_gt':
        return `gt(${input(ctx, block, 'OPERAND1', '""')}, ${input(ctx, block, 'OPERAND2', '""')})`;
    case 'operator_lt':
        return `lt(${input(ctx, block, 'OPERAND1', '""')}, ${input(ctx, block, 'OPERAND2', '""')})`;
    case 'operator_equals':
        return `eq(${input(ctx, block, 'OPERAND1', '""')}, ${input(ctx, block, 'OPERAND2', '""')})`;
    case 'operator_and':
        return `(${truthy(input(ctx, block, 'OPERAND1', '0'))} && ${truthy(input(ctx, block, 'OPERAND2', '0'))})`;
    case 'operator_or':
        return `(${truthy(input(ctx, block, 'OPERAND1', '0'))} || ${truthy(input(ctx, block, 'OPERAND2', '0'))})`;
    case 'operator_not':
        return `(!${truthy(input(ctx, block, 'OPERAND', '0'))})`;
    case 'operator_join':
        return `join(str(${input(ctx, block, 'STRING1', '""')}), str(${input(ctx, block, 'STRING2', '""')}))`;
    case 'operator_letter_of':
        return `char(str(${input(ctx, block, 'STRING', '""')}), ${num(input(ctx, block, 'LETTER', '1'))})`;
    case 'operator_length':
        return `strlen(str(${input(ctx, block, 'STRING', '""')}))`;
    case 'operator_contains':
        return `contain(str(${input(ctx, block, 'STRING1', '""')}), str(${input(ctx, block, 'STRING2', '""')}))`;

    // ---- 运动 / 外观 / 侦测 ----
    case 'motion_xposition':
        return host('xpos');
    case 'motion_yposition':
        return host('ypos');
    case 'motion_direction':
        return host('direction');
    case 'looks_size':
        return host('size');
    case 'looks_costumenumbername': {
        const v = fieldValue(block, 'NUMBER_NAME');
        const which = v === 'name' || v.includes('名') ? 'name' : 'number';
        return host('costume_info', [`"${which}"`]);
    }
    case 'sensing_timer':
        return host('timer');
    case 'sensing_answer':
        return host('answer');
    case 'sensing_keypressed':
        return host('key_pressed', [input(ctx, block, 'KEY_OPTION', '""')]);

    // ---- Copper 原生：类型 / 转换（直接编成 Copper 语言内建调用，不走宿主桥） ----
    case 'copper_type_of':
        return `type(${input(ctx, block, 'VALUE', '""')})`;
    case 'copper_to_int':
        return `int(${input(ctx, block, 'VALUE', '0')})`;
    case 'copper_to_float':
        return `float(${input(ctx, block, 'VALUE', '0')})`;
    case 'copper_to_str':
        return `str(${input(ctx, block, 'VALUE', '""')})`;
    case 'copper_to_bool':
        return `bool(${input(ctx, block, 'VALUE', '0')})`;
    case 'copper_dict_new':
        return '__dict_new()';
    case 'copper_dict_get':
        return `__dict_get(${input(ctx, block, 'DICT', '{}')}, ${input(ctx, block, 'KEY', '""')})`;
    case 'copper_dict_has':
        return `dictin(${input(ctx, block, 'DICT', '{}')}, ${input(ctx, block, 'KEY', '""')})`;
    case 'copper_dict_keys':
        return `dictallkey(${input(ctx, block, 'DICT', '{}')})`;
    case 'copper_dict_values':
        return `dictallval(${input(ctx, block, 'DICT', '{}')})`;
    case 'copper_dict_len':
        return `len(${input(ctx, block, 'DICT', '{}')})`;

    // ---- Copper 原生：列表值运算（表达式直接编成 Copper 内建 / 列表方法）----
    case 'copper_range':
        return `range(${num(input(ctx, block, 'FROM', '0'))}, ${num(input(ctx, block, 'TO', '10'))})`;
    case 'copper_min':
        return `min(${num(input(ctx, block, 'A', '0'))}, ${num(input(ctx, block, 'B', '0'))})`;
    case 'copper_max':
        return `max(${num(input(ctx, block, 'A', '0'))}, ${num(input(ctx, block, 'B', '0'))})`;
    case 'copper_list_len':
        return `len(${input(ctx, block, 'LIST', '[]')})`;
    case 'copper_list_sum':
        return `(${input(ctx, block, 'LIST', '[]')}).sum()`;
    case 'copper_list_join':
        return `(${input(ctx, block, 'LIST', '[]')}).join(${host('to_str', [input(ctx, block, 'SEP', '","')])})`;
    case 'copper_list_first':
        return `(${input(ctx, block, 'LIST', '[]')})[0]`;
    case 'copper_list_item':
        return `(${input(ctx, block, 'LIST', '[]')})[${num(input(ctx, block, 'INDEX', '0'))}]`;
    case 'copper_list_slice':
        return `(${input(ctx, block, 'LIST', '[]')}).slice(${num(input(ctx, block, 'START', '0'))}, ${num(input(ctx, block, 'END', '0'))})`;
    case 'copper_list_contains2':
        return `listin(${input(ctx, block, 'LIST', '[]')}, ${input(ctx, block, 'ITEM', '""')})`;
    case 'copper_list_indexof':
        return `(${input(ctx, block, 'LIST', '[]')}).index_of(${input(ctx, block, 'ITEM', '""')})`;

    // ---- Copper 原生：闭包 / 内联函数 / 高阶函数 ----
    case 'copper_fn_lambda': {
        const varId = fieldId(block, 'PARAM');
        const prev = ctx.localVars.get(varId);
        ctx.localVars.set(varId, '__lx');
        const body = input(ctx, block, 'BODY', '""');
        if (prev === undefined) {
            ctx.localVars.delete(varId);
        } else {
            ctx.localVars.set(varId, prev);
        }
        return `fn(__lx) return ${body}`;
    }
    case 'copper_fn_apply': {
        const fnExpr = input(ctx, block, 'FN', 'null');
        const arg = input(ctx, block, 'ARG', '""');
        return `(${fnExpr})(${arg})`;
    }
    case 'copper_list_map':
    case 'copper_list_filter': {
        const varId = fieldId(block, 'VARIABLE');
        const prev = ctx.localVars.get(varId);
        ctx.localVars.set(varId, '__it');
        const body = input(ctx, block, 'BODY', '""');
        if (prev === undefined) {
            ctx.localVars.delete(varId);
        } else {
            ctx.localVars.set(varId, prev);
        }
        const arrExpr = input(ctx, block, 'LIST', '[]');
        const helperName = `__${op === 'copper_list_map' ? 'map' : 'flt'}_${sanitizeId(block.id)}`;
        if (!ctx.b.fns.some((f) => f.name === helperName)) {
            const hf: FnInfo = {name: helperName, params: ['__arr'], owned: [], isMachine: false};
            hf.body = op === 'copper_list_map'
                ? ['list __out = []', 'for __it in __arr', `    __out.push(${body})`, 'return __out']
                : ['list __out = []', 'for __it in __arr', `    if (${truthy(body)})`, '        __out.push(__it)', 'return __out'];
            ctx.b.fns.push(hf);
        }
        return `${helperName}(${arrExpr})`;
    }
    case 'copper_list_reduce': {
        const itemId = fieldId(block, 'VARIABLE');
        const accId = fieldId(block, 'ACC');
        const prevItem = ctx.localVars.get(itemId);
        const prevAcc = ctx.localVars.get(accId);
        ctx.localVars.set(itemId, '__it');
        ctx.localVars.set(accId, '__acc');
        const body = input(ctx, block, 'BODY', '""');
        if (prevItem === undefined) {
            ctx.localVars.delete(itemId);
        } else {
            ctx.localVars.set(itemId, prevItem);
        }
        if (prevAcc === undefined) {
            ctx.localVars.delete(accId);
        } else {
            ctx.localVars.set(accId, prevAcc);
        }
        const arrExpr = input(ctx, block, 'LIST', '[]');
        const initExpr = input(ctx, block, 'INIT', '0');
        const helperName = `__rdc_${sanitizeId(block.id)}`;
        if (!ctx.b.fns.some((f) => f.name === helperName)) {
            const hf: FnInfo = {name: helperName, params: ['__arr', '__acc'], owned: [], isMachine: false};
            hf.body = ['for __it in __arr', `    __acc = ${body}`, 'return __acc'];
            ctx.b.fns.push(hf);
        }
        return `${helperName}(${arrExpr}, ${initExpr})`;
    }

    // ---- 数学增强（直接编成 Copper 内建函数）----
    case 'copper_pow':
        return `pow(${num(input(ctx, block, 'A', '0'))}, ${num(input(ctx, block, 'B', '0'))})`;
    case 'copper_sqrt':
        return `sqrt(${num(input(ctx, block, 'VALUE', '0'))})`;
    case 'copper_abs':
        return `abs(${num(input(ctx, block, 'VALUE', '0'))})`;
    case 'copper_floor':
        return `floor(${num(input(ctx, block, 'VALUE', '0'))})`;
    case 'copper_ceil':
        return `ceil(${num(input(ctx, block, 'VALUE', '0'))})`;
    case 'copper_atan2':
        return `atan2(${num(input(ctx, block, 'Y', '0'))}, ${num(input(ctx, block, 'X', '0'))})`;
    case 'copper_log':
        return `log(${num(input(ctx, block, 'VALUE', '1'))})`;
    case 'copper_pi':
        return '3.141592653589793';

    // ---- 文本增强（直接编成 Copper 方法 / 内建函数）----
    case 'copper_starts_with':
        return `(${host('to_str', [input(ctx, block, 'STRING1', '""')])}).starts_with(${host('to_str', [input(ctx, block, 'STRING2', '""')])})`;
    case 'copper_ends_with':
        return `(${host('to_str', [input(ctx, block, 'STRING1', '""')])}).ends_with(${host('to_str', [input(ctx, block, 'STRING2', '""')])})`;
    case 'copper_replace':
        return `(${host('to_str', [input(ctx, block, 'STRING1', '""')])}).replace(${host('to_str', [input(ctx, block, 'STRING2', '""')])}, ${host('to_str', [input(ctx, block, 'STRING3', '""')])})`;
    case 'copper_str_repeat':
        return `(${host('to_str', [input(ctx, block, 'VALUE', '""')])}).repeat(${num(input(ctx, block, 'TIMES', '2'))})`;
    case 'copper_str_chars':
        return `(${host('to_str', [input(ctx, block, 'VALUE', '""')])}).chars()`;
    case 'copper_text_to_int':
        return `(${host('to_str', [input(ctx, block, 'VALUE', '0')])}).to_int()`;
    case 'copper_text_to_float':
        return `(${host('to_str', [input(ctx, block, 'VALUE', '0')])}).to_float()`;

    // ---- 字符串增强（直接编成 Copper 内建函数）----
    case 'copper_str_upper':
        return `upper(${host('to_str', [input(ctx, block, 'VALUE', '""')])})`;
    case 'copper_str_lower':
        return `lower(${host('to_str', [input(ctx, block, 'VALUE', '""')])})`;
    case 'copper_str_trim':
        return `trim(${host('to_str', [input(ctx, block, 'VALUE', '""')])})`;
    case 'copper_str_split':
        return `split(${host('to_str', [input(ctx, block, 'VALUE', '""')])}, ${host('to_str', [input(ctx, block, 'SEP', '","')])})`;
    case 'copper_str_indexof':
        return `indexof(${host('to_str', [input(ctx, block, 'VALUE', '""')])}, ${host('to_str', [input(ctx, block, 'NEEDLE', '""')])})`;
    case 'copper_str_substr':
        return `substr(${host('to_str', [input(ctx, block, 'VALUE', '""')])}, ${num(input(ctx, block, 'START', '0'))}, ${num(input(ctx, block, 'LEN', '0'))})`;

    // ---- Copper 原生：真正的类 / self / 字段 / 方法调用 ----
    case 'copper_param': {
        const mappedParam = ctx.argMap.get(fieldValue(block, 'NAME'));
        return mappedParam ?? '""';
    }
    case 'copper_self':
        return 'self';
    case 'copper_self_get':
        return `self.${copperIdent(fieldValue(block, 'FIELD'), 'field')}`;
    case 'copper_field_get':
        return `(${input(ctx, block, 'OBJECT', 'null')}).${copperIdent(fieldValue(block, 'FIELD'), 'field')}`;
    case 'copper_class_new': {
        const cls = copperIdent(fieldValue(block, 'CLASS'), 'MyClass');
        const args = presentArgs(ctx, block, ['ARG1', 'ARG2', 'ARG3']);
        return `new ${cls}(${args.join(', ')})`;
    }
    case 'copper_method_call': {
        const args = presentArgs(ctx, block, ['ARG1', 'ARG2', 'ARG3']);
        return `(${input(ctx, block, 'OBJECT', 'null')}).${copperIdent(fieldValue(block, 'METHOD'), 'method')}(${args.join(', ')})`;
    }
    case 'copper_self_call': {
        const args = presentArgs(ctx, block, ['ARG1', 'ARG2', 'ARG3']);
        return `self.${copperIdent(fieldValue(block, 'METHOD'), 'method')}(${args.join(', ')})`;
    }

    // ---- Copper 原生：指针与类（真指针 / 真字典对象，直接编成 Copper 语法）----
    case 'copper_ptr_alloc':
        return `__ptr_new(${input(ctx, block, 'VALUE', '""')})`;
    case 'copper_ptr_get':
        return `(*(${input(ctx, block, 'PTR', '""')}))`;
    case 'copper_ptr_offset':
        return `((${input(ctx, block, 'PTR', '""')}) + ${num(input(ctx, block, 'OFFSET', '0'))})`;
    case 'copper_obj_new':
        return `__obj_new(${input(ctx, block, 'CLASS', '""')})`;
    case 'copper_obj_get':
        return `__obj_get(${input(ctx, block, 'OBJECT', '""')}, ${input(ctx, block, 'FIELD', '""')})`;
    case 'copper_obj_class':
        return `__obj_class(${input(ctx, block, 'OBJECT', '{}')})`;
    case 'copper_obj_fields':
        return `__obj_fields(${input(ctx, block, 'OBJECT', '{}')})`;
    case 'copper_obj_has':
        return `dictin(${input(ctx, block, 'OBJECT', '{}')}, ${input(ctx, block, 'FIELD', '""')})`;

    // ---- 自制积木参数 ----
    case 'argument_reporter_string_number':
    case 'argument_reporter_boolean': {
        const name = fieldValue(block, 'VALUE');
        const mapped = ctx.argMap.get(name);
        if (mapped) {
            return mapped;
        }
        return op === 'argument_reporter_boolean' ? 'false' : '""';
    }

    // ---- 广播菜单（影子块） ----
    case 'event_broadcast_menu':
        return escapeCopperString(fieldValue(block, 'BROADCAST_OPTION'));

    // ---- 自制积木调用（含返回值函数在表达式里调用）----
    case 'procedures_call':
        return procedureCallCode(ctx, block);

    default: {
        const stdSpec = STDLIB_BY_TYPE[op];
        if (stdSpec) {
            return stdCallCode(ctx, block, stdSpec);
        }
        const extSchema = extSchemas.get(op);
        if (extSchema) {
            return compileExtCall(ctx, block, extSchema, op);
        }
        ctx.errors.push(`表达式积木 ${op}（${block.id}）还没有对应的 Copper 实现，按 0 处理`);
        return '0';
    }
    }
}

/** 编译自制积木（命令或带返回值）的调用表达式。 */
function procedureCallCode(ctx: Ctx, block: AnyBlock): string {
    let proccode = '';
    let argIds: string[] = [];
    try {
        proccode = JSON.parse(block.mutation?.proccode ?? '""');
        argIds = JSON.parse(block.mutation?.argumentids ?? '[]');
    } catch {
        return '';
    }
    const info = ctx.procs.get(proccode);
    if (!info) {
        ctx.errors.push(`调用了找不到定义的自制积木「${proccode}」`);
        return '';
    }
    const args = argIds.map((aid) => input(ctx, block, aid, '""'));
    return `${info.fn}(${args.join(', ')})`;
}

/** 判断一个语句块是不是阻塞类（自制积木 v1 不支持挂起） */
function isBlockingStmt(op0: string): boolean {
    const op = normalizeOp(op0);
    return op === 'control_wait' || op === 'control_wait_until' ||
        op === 'looks_sayforsecs' || op === 'looks_thinkforsecs';
}

/** 普通函数（自制积木）的直线代码生成：语句直接铺开；阻塞积木退化成瞬时执行 */
function emitPlain(out: string[], blockId: string | null, ctx: Ctx, depth: number): void {
    let id = blockId;
    let guard = 0;
    while (id && guard++ < 10000) {
        const block = ctx.blocks[id];
        if (!block) {
            break;
        }
        const op = normalizeOp(block.opcode);
        const ind = '    '.repeat(depth);
        if (op === 'copper_comment') {
            id = block.next ?? null;
            continue;
        }
        if (isBlockingStmt(op)) {
            ctx.warnings.push(`自制积木里的「${op}」目前不支持等待，会立刻执行完`);
        }
        const stdSpec = STDLIB_BY_TYPE[op];
        if (stdSpec) {
            out.push(`${ind}${stdCallCode(ctx, block, stdSpec)}`);
            id = block.next ?? null;
            continue;
        }
        switch (op) {
        case 'copper_switch': {
            const m = input(ctx, block, 'MATCH', '""');
            const pairs: Array<[string, string | null]> = [];
            for (const [valName, doName] of [['CASE1', 'DO1'], ['CASE2', 'DO2'], ['CASE3', 'DO3']] as const) {
                if (block.inputs?.[valName] || block.inputs?.[doName]) {
                    pairs.push([input(ctx, block, valName, '""'), block.inputs?.[doName]?.block ?? null]);
                }
            }
            const renderSwitch = (idx: number): void => {
                if (idx < pairs.length) {
                    out.push(`${ind}if (${truthy(`eq(${m}, ${pairs[idx][0]})`)}) {`);
                    const sub: string[] = [];
                    emitPlain(sub, pairs[idx][1], ctx, depth + 1);
                    out.push(...(sub.length ? sub : [`${ind}    __h_nop()`]));
                    out.push(`${ind}} else {`);
                    renderSwitch(idx + 1);
                    out.push(`${ind}}`);
                } else {
                    out.push(`${ind}{`);
                    const sub: string[] = [];
                    emitPlain(sub, block.inputs?.ELSE?.block ?? null, ctx, depth + 1);
                    out.push(...(sub.length ? sub : [`${ind}    __h_nop()`]));
                    out.push(`${ind}}`);
                }
            };
            renderSwitch(0);
            break;
        }
        case 'copper_forin':
        case 'copper_forin_dict': {
            const varId = fieldId(block, 'VARIABLE');
            const loopVar = `__ev_${sanitizeId(id)}`;
            const listExpr = op === 'copper_forin'
                ? input(ctx, block, 'LIST', '[]')
                : `dictallkey(${input(ctx, block, 'DICT', '{}')})`;
            out.push(`${ind}for ${loopVar} in (${listExpr}) {`);
            out.push(`${ind}    ${varRef(ctx, varId)} = ${loopVar}`);
            const sub: string[] = [];
            emitPlain(sub, block.inputs?.SUBSTACK?.block ?? null, ctx, depth + 1);
            out.push(...(sub.length ? sub : [`${ind}    __h_nop()`]));
            out.push(`${ind}}`);
            break;
        }
        case 'control_if':
        case 'control_if_else': {
            const count = ifBranchCount(block);
            const hasElse = ifHasElseBranch(block, op);
            const renderBranch = (index: number): void => {
                if (index <= count) {
                    const cond = truthy(input(ctx, block, ifConditionName(index), '0'));
                    out.push(`${ind}if (${cond}) {`);
                    const sub: string[] = [];
                    emitPlain(sub, block.inputs?.[ifBranchName(index)]?.block ?? null, ctx, depth + 1);
                    out.push(...(sub.length ? sub : [`${ind}    __h_nop()`]));
                    out.push(`${ind}} else {`);
                    renderBranch(index + 1);
                    out.push(`${ind}}`);
                } else if (hasElse) {
                    const sub: string[] = [];
                    emitPlain(sub, block.inputs?.SUBSTACK2?.block ?? null, ctx, depth + 1);
                    out.push(...(sub.length ? sub : [`${ind}    __h_nop()`]));
                } else {
                    out.push(`${ind}__h_nop()`);
                }
            };
            renderBranch(1);
            break;
        }
        case 'control_repeat': {
            const count = input(ctx, block, 'TIMES', '0');
            const counter = `__cnt_${sanitizeId(id)}`;
            if (!ctx.counters.has(counter)) {
                ctx.counters.add(counter);
                ctx.b.globals.push(`int ${counter} = 0`);
            }
            out.push(`${ind}${counter} = 0`);
            out.push(`${ind}while (${counter} < ${num(count)})`);
            out.push(`${ind}    ${counter} = ${counter} + 1`);
            const sub: string[] = [];
            emitPlain(sub, block.inputs?.SUBSTACK?.block ?? null, ctx, depth + 1);
            out.push(...(sub.length ? sub : [`${ind}    __h_nop()`]));
            break;
        }
        case 'control_forever': {
            out.push(`${ind}while (true)`);
            const sub: string[] = [];
            emitPlain(sub, block.inputs?.SUBSTACK?.block ?? null, ctx, depth + 1);
            out.push(...(sub.length ? sub : [`${ind}    __h_nop()`]));
            break;
        }
        case 'control_while': {
            const cond = truthy(input(ctx, block, 'CONDITION', '0'));
            out.push(`${ind}while (${cond})`);
            const sub: string[] = [];
            emitPlain(sub, block.inputs?.SUBSTACK?.block ?? null, ctx, depth + 1);
            out.push(...(sub.length ? sub : [`${ind}    __h_nop()`]));
            break;
        }
        case 'control_repeat_until': {
            const cond = truthy(input(ctx, block, 'CONDITION', '0'));
            out.push(`${ind}while (!(${cond}))`);
            const sub: string[] = [];
            emitPlain(sub, block.inputs?.SUBSTACK?.block ?? null, ctx, depth + 1);
            out.push(...(sub.length ? sub : [`${ind}    __h_nop()`]));
            break;
        }
        case 'copper_for': {
            const varId = fieldId(block, 'VARIABLE');
            const from = input(ctx, block, 'FROM', '1');
            const to = input(ctx, block, 'TO', '10');
            const step = input(ctx, block, 'STEP', '1');
            const cur = varRef(ctx, varId);
            out.push(`${ind}${cur} = ${from}`);
            out.push(`${ind}while (((${num(step)} >= 0 && ${num(cur)} <= ${num(to)}) || (${num(step)} < 0 && ${num(cur)} >= ${num(to)})))`);
            const sub: string[] = [];
            emitPlain(sub, block.inputs?.SUBSTACK?.block ?? null, ctx, depth + 1);
            out.push(...(sub.length ? sub : [`${ind}    __h_nop()`]));
            out.push(`${ind}    ${cur} = (__h_num(${cur}) + __h_num(${step}))`);
            break;
        }
        case 'control_wait':
        case 'control_wait_until':
        case 'looks_sayforsecs':
        case 'looks_thinkforsecs':
            break;
        case 'control_stop': {
            const option = fieldValue(block, 'STOP_OPTION');
            if (option === 'all' || option === '全部') {
                out.push(`${ind}${host('stop_all')}`);
            }
            out.push(`${ind}return 0`);
            return;
        }
        case 'control_break':
        case 'control_continue':
            return;
        default: {
            const code = stmtCode(ctx, block);
            if (code) {
                for (const l of code.split('\n')) {
                    out.push(ind + l);
                }
            }
            break;
        }
        }
        id = block.next ?? null;
    }
}

/** 不涉及跳转的普通语句对应的宿主调用代码（多行用 \n 分隔）。返回空串表示跳过。 */
function stmtCode(ctx: Ctx, block: AnyBlock): string {
    const op = normalizeOp(block.opcode);
    switch (op) {
    // ---- 运动 ----
    case 'motion_movesteps':
        return host('move', [input(ctx, block, 'STEPS', '0')]);
    case 'motion_turnright':
        return host('turn', [input(ctx, block, 'DEGREES', '0')]);
    case 'motion_turnleft':
        return host('turn', [`(-${num(input(ctx, block, 'DEGREES', '0'))})`]);
    case 'motion_pointindirection':
        return host('point', [input(ctx, block, 'DIRECTION', '90')]);
    case 'motion_gotoxy':
        return host('goto_xy', [input(ctx, block, 'X', '0'), input(ctx, block, 'Y', '0')]);
    case 'motion_setx':
        return host('set_x', [input(ctx, block, 'X', '0')]);
    case 'motion_sety':
        return host('set_y', [input(ctx, block, 'Y', '0')]);
    case 'motion_changexby':
        return host('change_x', [input(ctx, block, 'DX', '0')]);
    case 'motion_changeyby':
        return host('change_y', [input(ctx, block, 'DY', '0')]);
    case 'motion_ifonedgebounce':
        return host('if_on_edge');
    case 'motion_setrotationstyle':
        return host('set_rotation_style', [escapeCopperString(fieldValue(block, 'STYLE'))]);
    case 'motion_pointtowards':
        return host('point_towards', [input(ctx, block, 'TOWARDS', '""')]);
    case 'motion_goto':
        return host('goto', [input(ctx, block, 'TO', '""')]);
    case 'motion_glideto':
        return host('glide_to', [input(ctx, block, 'SECS', '1'), input(ctx, block, 'TO', '""')]);
    case 'motion_glidesecstoxy':
        return host('glide_xy', [
            input(ctx, block, 'SECS', '1'), input(ctx, block, 'X', '0'), input(ctx, block, 'Y', '0')
        ]);

    // ---- 外观 ----
    case 'looks_show':
        return host('show');
    case 'looks_hide':
        return host('hide');
    case 'looks_setsizeto':
        return host('set_size', [input(ctx, block, 'SIZE', '100')]);
    case 'looks_changesizeby':
        return host('change_size', [input(ctx, block, 'CHANGE', '10')]);
    case 'looks_switchcostumeto':
        return host('set_costume', [input(ctx, block, 'COSTUME', '""')]);
    case 'looks_nextcostume':
        return host('next_costume');
    case 'looks_switchbackdropto':
        return host('set_backdrop', [input(ctx, block, 'BACKDROP', '""')]);
    case 'looks_nextbackdrop':
        return host('next_backdrop');
    case 'looks_cleargraphiceffects':
        return host('clear_effects');
    case 'looks_seteffectto':
        return host('set_effect', [escapeCopperString(fieldValue(block, 'EFFECT')), input(ctx, block, 'VALUE', '0')]);
    case 'looks_changeeffectby':
        return host('change_effect', [escapeCopperString(fieldValue(block, 'EFFECT')), input(ctx, block, 'CHANGE', '10')]);
    case 'looks_gotofrontback':
        return host('layer', [escapeCopperString(fieldValue(block, 'FRONT_BACK'))]);
    case 'looks_goforwardbackwardlayers':
        return host('change_layer', [
            `(${fieldValue(block, 'FORWARD_BACKWARD') === 'backward' ? '-' : ''}${num(input(ctx, block, 'NUM', '1'))})`
        ]);

    // ---- 声音 ----
    case 'sound_play':
    case 'sound_playuntildone':
        return host('play_sound', [input(ctx, block, 'SOUND_MENU', '""')]);
    case 'sound_stopallsounds':
        return host('stop_sounds');
    case 'sound_setvolumeto':
        return host('set_volume', [input(ctx, block, 'VOLUME', '100')]);
    case 'sound_changevolumeby':
        return host('change_volume', [input(ctx, block, 'VOLUME', '-10')]);

    // ---- 事件 ----
    case 'event_broadcast':
    case 'event_broadcastandwait':
        return host('broadcast', [input(ctx, block, 'BROADCAST_INPUT', '""')]);

    // ---- 数据：变量与列表都是真正的 Copper 全局变量，直接读写 ----
    case 'data_setvariableto':
        return `${varRef(ctx, fieldId(block, 'VARIABLE'))} = ${input(ctx, block, 'VALUE', '""')}`;
    case 'data_changevariableby': {
        const g = varRef(ctx, fieldId(block, 'VARIABLE'));
        return `${g} = (__h_num(${g}) + __h_num(${input(ctx, block, 'VALUE', '1')}))`;
    }
    case 'data_showvariable':
    case 'data_hidevariable':
        return '';
    case 'data_addtolist':
        return `__list_add(${varRef(ctx, fieldId(block, 'LIST'))}, ${input(ctx, block, 'ITEM', '""')})`;
    case 'data_deleteoflist':
        return `__list_del(${varRef(ctx, fieldId(block, 'LIST'))}, ${input(ctx, block, 'INDEX', '1')})`;
    case 'data_deletealloflist':
        return `__list_clear(${varRef(ctx, fieldId(block, 'LIST'))})`;
    case 'data_insertatlist':
        return `__list_insert(${varRef(ctx, fieldId(block, 'LIST'))}, ${input(ctx, block, 'INDEX', '1')}, ${input(ctx, block, 'ITEM', '""')})`;
    case 'data_replaceitemoflist':
        return `__list_set(${varRef(ctx, fieldId(block, 'LIST'))}, ${input(ctx, block, 'INDEX', '1')}, ${input(ctx, block, 'ITEM', '""')})`;
    case 'data_showlist':
    case 'data_hidelist':
        return '';

    // ---- 侦测 ----
    case 'sensing_resettimer':
        return host('reset_timer');
    case 'sensing_askandwait':
        return host('ask', [input(ctx, block, 'QUESTION', '""')]);

    // ---- 画笔 ----
    case 'pen_clear':
        return host('pen_clear');
    case 'pen_stamp':
        return host('pen_stamp');
    case 'pen_penDown':
        return host('pen_down');
    case 'pen_penUp':
        return host('pen_up');
    case 'pen_setPenColorToColor':
        return host('pen_set_color', [input(ctx, block, 'COLOR', '0')]);
    case 'pen_changePenColorParamBy':
        return host('pen_change_param', [
            input(ctx, block, 'COLOR_PARAM', '""'), input(ctx, block, 'VALUE', '10')
        ]);
    case 'pen_setPenColorParamTo':
        return host('pen_set_param', [
            input(ctx, block, 'COLOR_PARAM', '""'), input(ctx, block, 'VALUE', '0')
        ]);
    case 'pen_changePenSizeBy':
        return host('pen_change_size', [input(ctx, block, 'SIZE', '1')]);
    case 'pen_setPenSizeTo':
        return host('pen_set_size', [input(ctx, block, 'SIZE', '1')]);

    // ---- Copper 原生：注释（无运行指令）----
    case 'copper_comment':
        return '';
    // ---- Copper 原生：字典写入 / 删除（真 Copper 字典）----
    case 'copper_dict_set':
        return `__dict_set(${input(ctx, block, 'DICT', '{}')}, ${input(ctx, block, 'KEY', '""')}, ${input(ctx, block, 'VALUE', '""')})`;
    case 'copper_dict_delete':
        return `__dict_del(${input(ctx, block, 'DICT', '{}')}, ${input(ctx, block, 'KEY', '""')})`;

    // ---- Copper 原生：对象字段写 / 指针写 / 释放 / 方法调用 / 返回 ----
    case 'copper_self_set':
        return `self.${copperIdent(fieldValue(block, 'FIELD'), 'field')} = ${input(ctx, block, 'VALUE', '""')}`;
    case 'copper_field_set':
        return `(${input(ctx, block, 'OBJECT', 'null')}).${copperIdent(fieldValue(block, 'FIELD'), 'field')} = ${input(ctx, block, 'VALUE', '""')}`;
    case 'copper_method_do': {
        const args = presentArgs(ctx, block, ['ARG1', 'ARG2', 'ARG3']);
        return `(${input(ctx, block, 'OBJECT', 'null')}).${copperIdent(fieldValue(block, 'METHOD'), 'method')}(${args.join(', ')})`;
    }
    case 'copper_return':
        return `return ${input(ctx, block, 'VALUE', '0')}`;
    case 'copper_super': {
        const args = presentArgs(ctx, block, ['ARG1', 'ARG2', 'ARG3']);
        return `super(${args.join(', ')})`;
    }
    case 'copper_ptr_set':
        return `__ptr_set(${input(ctx, block, 'PTR', '""')}, ${input(ctx, block, 'VALUE', '""')})`;
    case 'copper_ptr_free':
        return `__ptr_free(${input(ctx, block, 'PTR', '""')})`;
    case 'copper_obj_set':
        return `__obj_set(${input(ctx, block, 'OBJECT', '{}')}, ${input(ctx, block, 'FIELD', '""')}, ${input(ctx, block, 'VALUE', '""')})`;
    case 'copper_obj_delete':
        return `__dict_del(${input(ctx, block, 'OBJECT', '{}')}, ${input(ctx, block, 'FIELD', '""')})`;

    // ---- 自制积木调用 ----
    case 'procedures_call':
        return procedureCallCode(ctx, block);

    default: {
        const stdSpec = STDLIB_BY_TYPE[op];
        if (stdSpec) {
            return stdCallCode(ctx, block, stdSpec);
        }
        const extSchema = extSchemas.get(op);
        if (extSchema) {
            return compileExtCall(ctx, block, extSchema, op);
        }
        ctx.errors.push(`语句积木 ${op}（${block.id}）还没有对应的 Copper 实现，已跳过`);
        return '';
    }
    }
}

/** 编译一条控制流 / 普通语句；返回进入状态号。 */
function compileStatement(ctx: Ctx, block: AnyBlock, next: number, ctrl: Ctrl): number {
    const op = normalizeOp(block.opcode);
    const b = ctx.b;

    // 注释块：纯说明，编译成直线跳转，不留任何运行指令。
    if (op === 'copper_comment') {
        return next;
    }
    // ---- 控制流 ----
    if (op === 'control_if' || op === 'control_if_else') {
        const s = b.newState();
        const count = ifBranchCount(block);
        const hasElse = ifHasElseBranch(block, op);
        const elseTarget = hasElse
            ? compileChain(ctx, block.inputs?.SUBSTACK2?.block ?? null, next, ctrl)
            : next;
        const render = (index: number, depth: number): string[] => {
            const ind = '    '.repeat(depth);
            if (index > count) {
                return [`${ind}__pc = ${elseTarget}`];
            }
            const cond = truthy(input(ctx, block, ifConditionName(index), '0'));
            const target = compileChain(ctx, block.inputs?.[ifBranchName(index)]?.block ?? null, next, ctrl);
            return [
                `${ind}if (${cond})`,
                `${ind}    __pc = ${target}`,
                `${ind}else`,
                ...render(index + 1, depth + 1)
            ];
        };
        b.add(s, [...render(1, 0), 'continue'].join('\n'));
        return s;
    }
    if (op === 'control_while') {
        const s = b.newState();
        const cond = truthy(input(ctx, block, 'CONDITION', '0'));
        const bodyCtrl: Ctrl = {breakTo: next, continueTo: s};
        const body = compileChain(ctx, block.inputs?.SUBSTACK?.block ?? null, s, bodyCtrl);
        b.add(s, `if (${cond})\n    __pc = ${body}\nelse\n    __pc = ${next}\ncontinue`);
        return s;
    }
    if (op === 'control_repeat_until') {
        const s = b.newState();
        const cond = truthy(input(ctx, block, 'CONDITION', '0'));
        const bodyCtrl: Ctrl = {breakTo: next, continueTo: s};
        const body = compileChain(ctx, block.inputs?.SUBSTACK?.block ?? null, s, bodyCtrl);
        b.add(s, `if (!${cond})\n    __pc = ${body}\nelse\n    __pc = ${next}\ncontinue`);
        return s;
    }
    if (op === 'control_repeat') {
        const sInit = b.newState();
        const sCond = b.newState();
        const sStep = b.newState();
        const counter = `__cnt_${sanitizeId(block.id)}`;
        if (!ctx.counters.has(counter)) {
            ctx.counters.add(counter);
            b.globals.push(`int ${counter} = 0`);
        }
        const count = num(input(ctx, block, 'TIMES', '0'));
        b.add(sInit, `${counter} = 0`);
        b.add(sInit, `__pc = ${sCond}`);
        b.add(sInit, 'continue');
        const bodyCtrl: Ctrl = {breakTo: next, continueTo: sStep};
        const body = compileChain(ctx, block.inputs?.SUBSTACK?.block ?? null, sStep, bodyCtrl);
        b.add(sCond, `if (${counter} < ${count})\n    __pc = ${body}\nelse\n    __pc = ${next}\ncontinue`);
        b.add(sStep, `${counter} = ${counter} + 1`);
        b.add(sStep, `__pc = ${sCond}`);
        b.add(sStep, 'continue');
        return sInit;
    }
    if (op === 'control_forever') {
        const s = b.newState();
        const bodyCtrl: Ctrl = {breakTo: next, continueTo: s};
        const body = compileChain(ctx, block.inputs?.SUBSTACK?.block ?? null, s, bodyCtrl);
        b.add(s, `__pc = ${body}`);
        b.add(s, 'continue');
        return s;
    }
    if (op === 'copper_for') {
        const sInit = b.newState();
        const sCond = b.newState();
        const sStep = b.newState();
        const g = varRef(ctx, fieldId(block, 'VARIABLE'));
        const from = input(ctx, block, 'FROM', '1');
        const to = input(ctx, block, 'TO', '10');
        const step = input(ctx, block, 'STEP', '1');
        b.add(sInit, `${g} = ${from}`);
        b.add(sInit, `__pc = ${sCond}`);
        b.add(sInit, 'continue');
        const bodyCtrl: Ctrl = {breakTo: next, continueTo: sStep};
        const body = compileChain(ctx, block.inputs?.SUBSTACK?.block ?? null, sStep, bodyCtrl);
        const cont = `((${num(step)} >= 0 && ${num(g)} <= ${num(to)}) || (${num(step)} < 0 && ${num(g)} >= ${num(to)}))`;
        b.add(sCond, `if (${cont})\n    __pc = ${body}\nelse\n    __pc = ${next}\ncontinue`);
        b.add(sStep, `${g} = (__h_num(${g}) + __h_num(${step}))`);
        b.add(sStep, `__pc = ${sCond}`);
        b.add(sStep, 'continue');
        return sInit;
    }
    if (op === 'control_for_each') {
        const sInit = b.newState();
        const sCond = b.newState();
        const sStep = b.newState();
        const varId = fieldId(block, 'VARIABLE');
        const listId = fieldId(block, 'LIST');
        const idx = `__idx_${sanitizeId(block.id)}`;
        if (!ctx.counters.has(idx)) {
            ctx.counters.add(idx);
            b.globals.push(`int ${idx} = 0`);
        }
        b.add(sInit, `${idx} = 1`);
        b.add(sInit, `__pc = ${sCond}`);
        b.add(sInit, 'continue');
        const bodyCtrl: Ctrl = {breakTo: next, continueTo: sStep};
        const body = compileChain(ctx, block.inputs?.SUBSTACK?.block ?? null, sStep, bodyCtrl);
        b.add(sCond, `if (${idx} <= len(${varRef(ctx, listId)}))\n    __pc = ${body}\nelse\n    __pc = ${next}\ncontinue`);
        b.add(sStep, `${varRef(ctx, varId)} = __list_item(${varRef(ctx, listId)}, ${idx})`);
        b.add(sStep, `${idx} = ${idx} + 1`);
        b.add(sStep, `__pc = ${sCond}`);
        b.add(sStep, 'continue');
        return sInit;
    }
    if (op === 'control_break') {
        return simple(ctx, '', ctrl.breakTo ?? next);
    }
    if (op === 'copper_switch') {
        const s = b.newState();
        const m = input(ctx, block, 'MATCH', '""');
        const cases: Array<{val: string; target: number}> = [];
        for (const [valName, doName] of [['CASE1', 'DO1'], ['CASE2', 'DO2'], ['CASE3', 'DO3']] as const) {
            const hasVal = !!block.inputs?.[valName];
            const hasDo = !!block.inputs?.[doName];
            if (!hasVal && !hasDo) {
                continue;
            }
            const val = input(ctx, block, valName, '""');
            const target = compileChain(ctx, block.inputs?.[doName]?.block ?? null, next, ctrl);
            cases.push({val, target});
        }
        const elseTarget = compileChain(ctx, block.inputs?.ELSE?.block ?? null, next, ctrl);
        const build = (i: number, depth: number): string[] => {
            const ind = '    '.repeat(depth);
            if (i >= cases.length) {
                return [`${ind}__pc = ${elseTarget}`];
            }
            const c = cases[i];
            return [
                `${ind}if (${truthy(`eq(${m}, ${c.val})`)})`,
                `${ind}    __pc = ${c.target}`,
                `${ind}else`,
                ...build(i + 1, depth + 1)
            ];
        };
        b.add(s, build(0, 0).join('\n'));
        b.add(s, 'continue');
        return s;
    }
    if (op === 'copper_forin' || op === 'copper_forin_dict') {
        const sInit = b.newState();
        const sCond = b.newState();
        const sStep = b.newState();
        const varId = fieldId(block, 'VARIABLE');
        const listVar = `__ll_${sanitizeId(block.id)}`;
        const idx = `__idx_${sanitizeId(block.id)}`;
        if (!ctx.counters.has(listVar)) {
            ctx.counters.add(listVar);
            b.globals.push(`list ${listVar} = []`);
        }
        if (!ctx.counters.has(idx)) {
            ctx.counters.add(idx);
            b.globals.push(`int ${idx} = 0`);
        }
        const listExpr = op === 'copper_forin'
            ? input(ctx, block, 'LIST', '[]')
            : `dictallkey(${input(ctx, block, 'DICT', '{}')})`;
        b.add(sInit, `${listVar} = ${listExpr}`);
        b.add(sInit, `${idx} = 0`);
        b.add(sInit, `__pc = ${sCond}`);
        b.add(sInit, 'continue');
        const bodyCtrl: Ctrl = {breakTo: next, continueTo: sStep};
        const body = compileChain(ctx, block.inputs?.SUBSTACK?.block ?? null, sStep, bodyCtrl);
        b.add(sCond, `if (${idx} < len(${listVar}))\n    __pc = ${body}\nelse\n    __pc = ${next}\ncontinue`);
        b.add(sStep, `${varRef(ctx, varId)} = ${listVar}[${idx}]`);
        b.add(sStep, `${idx} = ${idx} + 1`);
        b.add(sStep, `__pc = ${sCond}`);
        b.add(sStep, 'continue');
        return sInit;
    }
    if (op === 'control_continue') {
        return simple(ctx, '', ctrl.continueTo ?? next);
    }
    if (op === 'control_stop') {
        const option = fieldValue(block, 'STOP_OPTION');
        if (option === 'all' || option === '全部') {
            const s = b.newState();
            b.add(s, host('stop_all'));
            b.add(s, '__pc = -1');
            b.add(s, 'return 0');
            return s;
        }
        if (option === 'other scripts in sprite' || option === 'other scripts in stage'
            || option.includes('其它') || option.includes('其他')) {
            return simple(ctx, host('stop_other'), next);
        }
        const s = b.newState();
        b.add(s, '__pc = -1');
        b.add(s, 'return 0');
        return s;
    }
    if (op === 'control_wait') {
        const s = b.newState();
        const secs = input(ctx, block, 'DURATION', '1');
        b.add(s, `if (${host('wait', [secs])} == 1)\n    __pc = ${s}\n    return 0`);
        b.add(s, `__pc = ${next}`);
        b.add(s, 'continue');
        return s;
    }
    if (op === 'control_wait_until') {
        const s = b.newState();
        const cond = truthy(input(ctx, block, 'CONDITION', '0'));
        b.add(s, `if (${cond})\n    __pc = ${next}\n    continue`);
        b.add(s, `__pc = ${s}`);
        b.add(s, 'return 0');
        return s;
    }
    if (op === 'looks_say' || op === 'looks_think') {
        const kind = op === 'looks_say' ? 'say' : 'think';
        return simple(ctx, host('say', [input(ctx, block, 'MESSAGE', '""'), `"${kind}"`]), next);
    }
    if (op === 'looks_sayforsecs' || op === 'looks_thinkforsecs') {
        const s = b.newState();
        const kind = op === 'looks_sayforsecs' ? 'say' : 'think';
        const msg = input(ctx, block, 'MESSAGE', '""');
        const secs = input(ctx, block, 'SECS', '2');
        b.add(s, host('say', [msg, `"${kind}"`]));
        b.add(s, `if (${host('wait', [secs])} == 1)\n    __pc = ${s}\n    return 0`);
        b.add(s, host('say', ['""', `"${kind}"`]));
        b.add(s, `__pc = ${next}`);
        b.add(s, 'continue');
        return s;
    }

    // ---- 普通语句 ----
    if (isBlockingStmt(op)) {
        return next;
    }
    // COGame / COGL 的 end() 相当于「提交这一帧」：顺手让出 16ms，放进「重复执行」
    // 里就是一帧一帧地跑，而不是在同一个 tick 里空转把 wasm 步数跑满。
    const frameSpec = STDLIB_BY_TYPE[op];
    if (frameSpec && frameSpec.fn === 'end' &&
        (frameSpec.ns === 'cogame2' || frameSpec.ns === 'cogame3' || frameSpec.ns === 'cogl')) {
        const sCall = b.newState();
        const sWait = b.newState();
        b.add(sCall, stdCallCode(ctx, block, frameSpec));
        b.add(sCall, `__pc = ${sWait}`);
        b.add(sCall, 'continue');
        b.add(sWait, `if (${host('wait', ['0.016'])} == 1)\n    __pc = ${sWait}\n    return 0`);
        b.add(sWait, `__pc = ${next}`);
        b.add(sWait, 'continue');
        return sCall;
    }
    const code = stmtCode(ctx, block);
    return simple(ctx, code, next);
}