/**
 * Copper 运行时调度器：接管 VM 的 startHats，把每个帽子脚本编成 Copper 源码、
 * 在 wasm 里开一条线程，并每帧（BEFORE_EXECUTE）推进一次。
 *
 * 原 scratch-vm 的 JS 编译执行链路（sequencer / compiler / blocks 里的逐积木函数）
 * 在这一层被完全绕过：startHats 不再创建 JS 线程，BEFORE_EXECUTE 期间跑的是 Copper VM。
 */
import {compileTarget, setExtensionSchemas, type CompiledHat, type CompiledVar, type ExtBlockSchema} from './compile';
import {createHostHandler, type HostContext} from './host';
import * as copper from './wasm';

interface CThread {
    tid: number;
    targetId: string;
    fn: string;
    target: any;
    dead: boolean;
    vars: CompiledVar[];
    /** 各变量上一次同步时的 JSON（用来判断是 VM 改了还是 Copper 改了） */
    lastSynced: Map<string, string>;
}

interface QueuedStart {
    generation: number;
    targetId: string;
    source: string;
    fn: string;
    vars: CompiledVar[];
}

const COPPER_HATS = new Set([
    'event_whenflagclicked',
    'event_whenbroadcastreceived',
    'event_whenthisspriteclicked',
    'event_whenstageclicked',
    'event_whenkeypressed',
    'event_whenbackdropswitchesto',
    'event_whengreaterthan',
    'control_start_as_clone',
    'gandiScene_whenSceneStarts'
]);

export class CopperController implements HostContext {
    readonly vm: any;
    readonly runtime: any;
    current: CThread | null = null;
    readonly waitDeadline = new Map<number, number>();
    private threads: CThread[] = [];
    private queued: QueuedStart[] = [];
    private pendingBroadcasts: string[] = [];
    private stopAllRequested = false;
    private stopOtherRequest: {targetId: string; exceptTid: number} | null = null;
    private generation = 0;
    /**
     * Copper 里是类对象 / 指针 / 这类 VM 存不下的值（同步出去是 null）的变量。
     * 记下同步时 VM 变量原本的值：只要 VM 那边没改动，就不要拿空字符串把 Copper 里的对象冲掉。
     */
    private readonly opaqueVars = new Map<string, unknown>();
    private ready = false;
    /** 最近一次编译/运行出错的信息，界面可读 */
    lastError = '';
    /** 最近一帧调用的结果（调试用） */
    lastRun: {fn: string; ok: boolean; pc: number; error?: string} | null = null;

    constructor(vm: any) {
        this.vm = vm;
        this.runtime = vm.runtime;
        copper.setHostHandler(createHostHandler(() => (this.current ? this : null)));
        copper.loadCopper().then(() => {
            this.ready = true;
            this.flushQueue();
        }).catch((e: unknown) => {
            console.error('[copper] 运行时加载失败', e);
            this.lastError = String(e);
        });
    }

    // ---- HostContext ----
    get target(): any {
        return this.current?.target ?? null;
    }

    get tid(): number {
        return this.current?.tid ?? -1;
    }

    requestBroadcast(name: string): void {
        if (name) {
            this.pendingBroadcasts.push(name);
        }
    }

    requestStopAll(): void {
        this.stopAllRequested = true;
    }

    requestStopOther(): void {
        if (this.current) {
            this.stopOtherRequest = {targetId: this.current.targetId, exceptTid: this.current.tid};
        }
    }

    // ---- 编译 / 启动 ----
    startHats(opcode: string, matchFields?: Record<string, string>, optTarget?: any): unknown[] {
        if (!COPPER_HATS.has(opcode)) {
            return [];
        }
        const targets: any[] = optTarget ? [optTarget] : [...(this.runtime.targets ?? [])];
        for (const target of targets) {
            if (!target || target.isRemoved || !target.blocks?._blocks) {
                continue;
            }
            const blockCount = Object.keys(target.blocks._blocks).length;
            if (blockCount === 0) {
                continue;
            }
            let compiled: ReturnType<typeof compileTarget>;
            try {
                this.syncExtensionSchemas();
                compiled = compileTarget(target);
            } catch (e) {
                console.error('[copper] 编译失败', target?.getName?.(), e);
                this.lastError = `编译失败：${String(e)}`;
                continue;
            }
            if (compiled.errors.length) {
                console.warn('[copper] 编译提示：', compiled.errors.join('\n'));
                this.lastError = compiled.errors.join('\n');
            }
            if (compiled.warnings.length) {
                console.warn('[copper] 编译提示：', compiled.warnings.join('\n'));
            }
            for (const hat of compiled.hats) {
                if (hat.opcode !== opcode) {
                    continue;
                }
                if (!this.matchHat(hat, matchFields)) {
                    continue;
                }
                this.spawn(target, compiled.source, hat.fn, compiled.vars);
            }
        }
        // 返回空数组：没有 JS 线程，全部由 Copper 执行
        return [];
    }

    private syncExtensionSchemas(): void {
        const map = new Map<string, ExtBlockSchema>();
        const cats: any[] = (this.runtime as any)?._blockInfo ?? [];
        for (const cat of cats) {
            for (const b of cat?.blocks ?? []) {
                const json = b?.json;
                if (!json?.type) {
                    continue;
                }
                const args: ExtBlockSchema['args'] = [];
                const args0 = json.args0 || json.arguments;
                if (Array.isArray(args0)) {
                    for (const def of args0) {
                        if (def?.name) {
                            args.push({name: def.name, kind: def.type === 'input_value' ? 'input' : 'field'});
                        }
                    }
                } else {
                    for (const name of Object.keys(json.inputs || {})) {
                        args.push({name, kind: 'input'});
                    }
                    for (const name of Object.keys(json.fields || {})) {
                        args.push({name, kind: 'field'});
                    }
                }
                map.set(json.type, {args, reporter: !('previousStatement' in json) && !('nextStatement' in json)});
            }
        }
        setExtensionSchemas(map);
    }

    private matchHat(hat: CompiledHat, matchFields?: Record<string, string>): boolean {
        if (!matchFields) {
            return true;
        }
        for (const key of Object.keys(matchFields)) {
            const want = matchFields[key];
            if (want === undefined || want === null) {
                continue;
            }
            const got = hat.fields[key];
            if (key === 'BROADCAST_OPTION') {
                if (String(got ?? '').toLowerCase() !== String(want).toLowerCase()) {
                    return false;
                }
            } else if (String(got ?? '') !== String(want)) {
                // 没带这个字段的帽子（比如绿旗）不受按键/背景字段限制
                if (got !== undefined) {
                    return false;
                }
            }
        }
        return true;
    }

    private spawn(target: any, source: string, fn: string, vars: CompiledVar[]): void {
        if (!this.ready) {
            this.queued.push({generation: this.generation, targetId: target.id, source, fn, vars});
            return;
        }
        const res = copper.startThread(source);
        if (res.error || res.tid < 0) {
            console.error('[copper] Copper 编译失败：', res.error);
            this.lastError = res.error || 'Copper 编译失败';
            return;
        }
        this.threads.push({tid: res.tid, targetId: target.id, fn, target, dead: false, vars, lastSynced: new Map()});
    }

    private findVariable(target: any, id: string): any {
        try {
            const own = target?.lookupVariableById?.(id);
            if (own) {
                return own;
            }
            const stage = this.runtime.getTargetForStage?.();
            return stage?.lookupVariableById?.(id) ?? null;
        } catch {
            return null;
        }
    }

    /** VM → Copper：VM 里变量变了（或线程刚启动）就把当前值推进 Copper 全局变量。 */
    private syncVmToCopper(th: CThread): void {
        const target = this.runtime.getTargetById?.(th.targetId) ?? th.target;
        for (const v of th.vars) {
            const vmVar = this.findVariable(target, v.id);
            if (!vmVar) {
                continue;
            }
            const okey = String(vmVar.id ?? v.id);
            // 这个变量在 Copper 里装着对象/指针：VM 里没有对应值，除非用户或其它脚本真的改了 VM 变量，否则别回推
            if (this.opaqueVars.has(okey)) {
                const snapshot = this.opaqueVars.get(okey);
                if (vmVar.value === snapshot) {
                    continue;
                }
                this.opaqueVars.delete(okey);
            }
            let val: unknown = vmVar.value;
            if (v.isList) {
                if (!Array.isArray(val)) {
                    val = val === undefined || val === null || val === '' ? [] : [String(val)];
                }
            } else if (Array.isArray(val)) {
                val = val.join('');
            } else if (val === undefined) {
                val = '';
            }
            let json: string;
            try {
                json = JSON.stringify(val);
            } catch {
                json = '""';
            }
            if (json === undefined) {
                json = '""';
            }
            if (th.lastSynced.get(v.id) === json) {
                continue;
            }
            if (copper.setThreadGlobalJson(th.tid, v.global, val)) {
                th.lastSynced.set(v.id, json);
            }
        }
    }

    /** Copper → VM：把 Copper 全局变量里改过的值写回 VM 变量（监视器、其它脚本、扩展都读它）。 */
    private syncCopperToVm(th: CThread): void {
        const target = this.runtime.getTargetById?.(th.targetId) ?? th.target;
        for (const v of th.vars) {
            const val = copper.getThreadGlobalJson(th.tid, v.global);
            if (val === undefined) {
                continue;
            }
            let json: string;
            try {
                json = JSON.stringify(val);
            } catch {
                json = 'null';
            }
            if (json === undefined) {
                json = 'null';
            }
            if (th.lastSynced.get(v.id) === json) {
                continue;
            }
            const vmVar = this.findVariable(target, v.id);
            if (!vmVar) {
                continue;
            }
            if (v.isList) {
                vmVar.value = Array.isArray(val) ? val.map((x) => (x === null || x === undefined ? '' : String(x))) : [];
            } else if (val === null) {
                // 类对象 / 指针 / 函数：Copper 转不成 JSON，保留 VM 原来的值，并记住这是个不透明变量
                const okey = String(vmVar.id ?? v.id);
                if (!this.opaqueVars.has(okey)) {
                    this.opaqueVars.set(okey, vmVar.value);
                }
                th.lastSynced.set(v.id, '__opaque__');
                continue;
            } else {
                vmVar.value = val as string | number | boolean;
            }
            th.lastSynced.set(v.id, json);
        }
    }

    private flushQueue(): void {
        const queued = this.queued;
        this.queued = [];
        for (const q of queued) {
            if (q.generation !== this.generation) {
                continue;
            }
            const target = this.runtime.getTargetById?.(q.targetId)
                ?? (this.runtime.targets ?? []).find((t: any) => t.id === q.targetId);
            if (!target) {
                continue;
            }
            this.spawn(target, q.source, q.fn, q.vars);
        }
    }

    // ---- 每帧推进 ----
    tick(): void {
        if (!this.ready) {
            return;
        }
        // 上一帧请求的广播（广播可能带来新线程）
        this.flushBroadcasts();
        if (this.threads.length > 0) {
            const list = this.threads.slice();
            for (const th of list) {
                if (th.dead) {
                    continue;
                }
                const target = this.runtime.getTargetById?.(th.targetId) ?? th.target;
                if (!target || target.isRemoved) {
                    this.dispose(th);
                    continue;
                }
                th.target = target;
                this.current = th;
                let result: copper.CallResult;
                try {
                    this.syncVmToCopper(th);
                    result = copper.callThreadFn(th.tid, th.fn);
                } catch (e) {
                    this.current = null;
                    console.error('[copper] 运行时异常', e);
                    this.dispose(th);
                    continue;
                }
                this.current = null;
                try {
                    this.syncCopperToVm(th);
                } catch (e) {
                    console.warn('[copper] 变量同步出错', e);
                }
                this.lastRun = {fn: th.fn, ok: result.ok, pc: result.pc, error: result.error};
                if (!result.ok) {
                    console.error('[copper] 运行时错误：', result.error);
                    this.lastError = result.error || '';
                    this.dispose(th);
                    continue;
                }
                if (result.pc < 0) {
                    this.dispose(th);
                }
            }
        }
        // 本帧里脚本请求的停止 / 广播，等 wasm 调用返回后再处理
        if (this.stopAllRequested) {
            this.stopAllRequested = false;
            this.stopOtherRequest = null;
            this.stopAll();
            try {
                this.runtime.stopAll?.();
            } catch (e) {
                console.warn('[copper] stopAll 出错', e);
            }
        } else if (this.stopOtherRequest) {
            const {targetId, exceptTid} = this.stopOtherRequest;
            this.stopOtherRequest = null;
            for (const th of this.threads) {
                if (th.targetId === targetId && th.tid !== exceptTid && !th.dead) {
                    this.dispose(th);
                }
            }
        }
        this.flushBroadcasts();
    }

    private flushBroadcasts(): void {
        if (this.pendingBroadcasts.length === 0) {
            return;
        }
        const names = this.pendingBroadcasts;
        this.pendingBroadcasts = [];
        for (const name of names) {
            this.startHats('event_whenbroadcastreceived', {BROADCAST_OPTION: name});
        }
    }

    private dispose(th: CThread): void {
        if (th.dead) {
            return;
        }
        th.dead = true;
        this.waitDeadline.delete(th.tid);
        copper.disposeThread(th.tid);
        const idx = this.threads.indexOf(th);
        if (idx >= 0) {
            this.threads.splice(idx, 1);
        }
    }

    /** 停止全部 Copper 线程（PROJECT_STOP_ALL / 全部停止积木）。 */
    stopAll(): void {
        this.generation++;
        this.pendingBroadcasts = [];
        this.queued = [];
        this.stopOtherRequest = null;
        this.stopAllRequested = false;
        this.waitDeadline.clear();
        this.opaqueVars.clear();
        for (const th of this.threads) {
            if (!th.dead) {
                th.dead = true;
                copper.disposeThread(th.tid);
            }
        }
        this.threads = [];
        this.current = null;
        copper.resetAll();
    }

    /** 给调试/界面看：当前有多少条 Copper 线程在跑 */
    get activeCount(): number {
        return this.threads.length;
    }
}

/** 把 Copper 运行时装进一个 VM 实例（幂等）。 */
export function installCopper(vm: any): CopperController | null {
    const runtime = vm?.runtime;
    if (!runtime) {
        return null;
    }
    if (runtime.__copperController) {
        return runtime.__copperController as CopperController;
    }
    const controller = new CopperController(vm);
    runtime.__copperController = controller;
    // 接管帽子启动：不再走 scratch-vm 的线程创建
    runtime.startHats = function startHatsCopper(
        opcode: string, matchFields?: Record<string, string>, optTarget?: any
    ): unknown[] {
        return controller.startHats(opcode, matchFields, optTarget);
    };
    runtime.on('BEFORE_EXECUTE', () => controller.tick());
    runtime.on('PROJECT_STOP_ALL', () => controller.stopAll());
    return controller;
}