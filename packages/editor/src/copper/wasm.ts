/**
 * Copper 运行时（wasm）的加载与调用封装。
 *
 * wasm 模块（copper.wasm，由 FloatLab/copper/wasm 编译而来）导出：
 *   - copper_new_thread(len)      从共享缓冲里的源码新建一个 Copper 线程（VM 实例），返回 tid
 *   - copper_thread_dispose(tid)  销毁线程
 *   - copper_reset_all()          清掉全部线程
 *   - copper_thread_call(tid, fnPtr, fnLen)  调用线程里的一个函数；返回 0 成功 / 1 出错 / 2 无线程
 *   - copper_thread_pc(tid)       读全局 __pc（-1 表示脚本已结束，-2 表示还没开始）
 *   - copper_src_ptr()/copper_src_cap()  写源码用的共享缓冲
 *   - copper_out_ptr()/copper_out_len()  错误信息 / 输出文本
 *
 * 宿主函数：Copper 源码里调用 `__h_xxx(...)` 会走 wasm 导入的 fl_host_call，
 * 参数和返回值都编码成 JSON 穿过边界，由这里转交给上层注册的 handler。
 */

export interface CopperExports {
    memory: WebAssembly.Memory;
    copper_src_ptr(): number;
    copper_src_cap(): number;
    copper_new_thread(len: number): number;
    copper_thread_dispose(tid: number): void;
    copper_reset_all(): void;
    copper_thread_call(tid: number, fnPtr: number, fnLen: number): number;
    copper_thread_pc(tid: number): number;
    copper_thread_global_json(tid: number, namePtr: number, nameLen: number): number;
    copper_thread_set_global_json(tid: number, namePtr: number, nameLen: number, valPtr: number, valLen: number): number;
    copper_out_ptr(): number;
    copper_out_len(): number;
}

export type HostHandler = (name: string, args: unknown[]) => unknown;

const enc = new TextEncoder();
const dec = new TextDecoder();

let exportsRef: CopperExports | null = null;
let loading: Promise<void> | null = null;
let hostHandler: HostHandler | null = null;

function handleHostCall(
    ex: CopperExports,
    namePtr: number, nameLen: number,
    argsPtr: number, argsLen: number,
    outPtr: number, outCap: number
): number {
    const name = dec.decode(new Uint8Array(ex.memory.buffer, namePtr, nameLen));
    let args: unknown[] = [];
    try {
        args = JSON.parse(dec.decode(new Uint8Array(ex.memory.buffer, argsPtr, argsLen)));
    } catch {
        args = [];
    }
    let result: unknown = null;
    try {
        result = hostHandler ? hostHandler(name, args) : null;
    } catch (e) {
        console.error('[copper] 宿主函数出错', name, e);
        result = null;
    }
    if (result === undefined) {
        result = null;
    }
    let payload: Uint8Array;
    try {
        payload = enc.encode(JSON.stringify(result));
    } catch {
        payload = enc.encode('null');
    }
    if (payload.length > outCap) {
        return -1;
    }
    // 宿主调用期间 wasm 内存可能增长过，重新取一次 buffer
    new Uint8Array(ex.memory.buffer, outPtr, payload.length).set(payload);
    return payload.length;
}

export function isCopperReady(): boolean {
    return exportsRef !== null;
}

export function setHostHandler(handler: HostHandler | null): void {
    hostHandler = handler;
}

/** 加载并实例化 copper.wasm（只做一次）。 */
export function loadCopper(): Promise<void> {
    if (exportsRef) {
        return Promise.resolve();
    }
    if (loading) {
        return loading;
    }
    loading = (async () => {
        const mod = await import('./copper.wasm?url');
        const resp = await fetch(mod.default);
        if (!resp.ok) {
            throw new Error(`copper.wasm 加载失败：HTTP ${resp.status}`);
        }
        const bytes = await resp.arrayBuffer();
        let ex: CopperExports | null = null;
        const imports = {
            env: {
                fl_host_call: (
                    namePtr: number, nameLen: number,
                    argsPtr: number, argsLen: number,
                    outPtr: number, outCap: number
                ): number => {
                    if (!ex) {
                        return -1;
                    }
                    return handleHostCall(ex, namePtr, nameLen, argsPtr, argsLen, outPtr, outCap);
                }
            }
        };
        const {instance} = await WebAssembly.instantiate(bytes, imports);
        ex = instance.exports as unknown as CopperExports;
        exportsRef = ex;
    })();
    return loading;
}

function outText(): string {
    const ex = exportsRef;
    if (!ex) {
        return '';
    }
    const len = ex.copper_out_len();
    if (!len) {
        return '';
    }
    return dec.decode(new Uint8Array(ex.memory.buffer, ex.copper_out_ptr(), len));
}

/** 往共享缓冲写一段源码，返回写入长度；放不下返回 -1。 */
function writeSource(src: Uint8Array): number {
    const ex = exportsRef!;
    if (src.length > ex.copper_src_cap()) {
        return -1;
    }
    const ptr = ex.copper_src_ptr();
    new Uint8Array(ex.memory.buffer, ptr, src.length).set(src);
    return src.length;
}

export interface StartResult {
    tid: number;
    error?: string;
}

/** 用一段 Copper 源码新建一个线程（编译 + 启动）。 */
export function startThread(source: string): StartResult {
    const ex = exportsRef;
    if (!ex) {
        return {tid: -1, error: 'copper.wasm 还没加载好'};
    }
    const bytes = enc.encode(source);
    const len = writeSource(bytes);
    if (len < 0) {
        return {tid: -1, error: `Copper 源码超过 ${ex.copper_src_cap()} 字节缓冲`};
    }
    const tid = ex.copper_new_thread(len);
    if (tid < 0) {
        return {tid, error: outText() || `Copper 编译失败（${tid}）`};
    }
    return {tid};
}

/** 读线程里一个全局变量的 JSON 值；读不到返回 undefined。 */
export function getThreadGlobalJson(tid: number, name: string): unknown {
    const ex = exportsRef;
    if (!ex || tid < 0) {
        return undefined;
    }
    const nb = enc.encode(name);
    const ptr = ex.copper_src_ptr();
    new Uint8Array(ex.memory.buffer, ptr, nb.length).set(nb);
    const code = ex.copper_thread_global_json(tid, ptr, nb.length);
    if (code !== 0) {
        return undefined;
    }
    const text = outText();
    if (!text) {
        return undefined;
    }
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

/** 把 JSON 值写进线程里的一个全局变量。 */
export function setThreadGlobalJson(tid: number, name: string, value: unknown): boolean {
    const ex = exportsRef;
    if (!ex || tid < 0) {
        return false;
    }
    const nb = enc.encode(name);
    const vb = enc.encode(JSON.stringify(value === undefined ? null : value));
    const cap = ex.copper_src_cap();
    const total = nb.length + vb.length;
    if (total > cap) {
        return false;
    }
    const ptr = ex.copper_src_ptr();
    const mem = new Uint8Array(ex.memory.buffer, ptr, total);
    mem.set(nb, 0);
    mem.set(vb, nb.length);
    const code = ex.copper_thread_set_global_json(tid, ptr, nb.length, ptr + nb.length, vb.length);
    return code === 1;
}

export function disposeThread(tid: number): void {
    if (exportsRef && tid >= 0) {
        exportsRef.copper_thread_dispose(tid);
    }
}

export function resetAll(): void {
    if (exportsRef) {
        exportsRef.copper_reset_all();
    }
}

export interface CallResult {
    ok: boolean;
    error?: string;
    /** 当前 __pc：-1 = 脚本跑完，-2 = 还没开始，>=0 = 停在某个状态 */
    pc: number;
}

const FN_BUF: number[] = [];

/** 调用线程里的一个函数（每帧对正在跑的脚本调一次）。 */
export function callThreadFn(tid: number, fn: string): CallResult {
    const ex = exportsRef;
    if (!ex) {
        return {ok: false, error: 'copper.wasm 还没加载好', pc: -1};
    }
    const bytes = enc.encode(fn);
    FN_BUF.length = 0;
    for (let i = 0; i < bytes.length; i++) {
        FN_BUF.push(bytes[i]);
    }
    const ptr = ex.copper_src_ptr();
    new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
    const code = ex.copper_thread_call(tid, ptr, bytes.length);
    const pc = Number(ex.copper_thread_pc(tid));
    if (code !== 0) {
        const msg = outText();
        return {ok: false, error: msg || `Copper 调用失败（${code}）`, pc};
    }
    return {ok: true, pc};
}