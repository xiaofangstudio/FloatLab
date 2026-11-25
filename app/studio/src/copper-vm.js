/**
 * Persistent Copper VM host.
 *
 * Loads runtime/copper-wasm once. The module exposes:
 *   copper_vm_load / copper_vm_call / copper_vm_call_i64
 *   copper_vm_get_global_f64 / copper_vm_set_global_f64 / copper_vm_set_global_i64
 *   copper_vm_dispose
 *
 * Unlike the old float-copper-runner one-shot path, this VM keeps globals,
 * closures and manual memory between frames.
 */

const WASM_URL = 'copper/copper.wasm';
let wasmPromise = null;

const loadWasm = () => {
    if (!wasmPromise) {
        wasmPromise = (async () => {
            const response = await fetch(WASM_URL);
            if (!response.ok) throw new Error(`Copper wasm 加载失败（HTTP ${response.status}）`);
            let instance;
            try {
                instance = (await WebAssembly.instantiateStreaming(response.clone(), {})).instance;
            } catch (error) {
                const bytes = await response.arrayBuffer();
                instance = (await WebAssembly.instantiate(bytes, {})).instance;
            }
            return instance.exports;
        })();
    }
    return wasmPromise;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

class CopperVM {
    constructor () {
        this.exports = null;
        this.loaded = false;
        this.lastOutput = '';
    }

    async init () {
        if (!this.exports) this.exports = await loadWasm();
        return this;
    }

    writeString (value) {
        const bytes = encoder.encode(value);
        if (bytes.length > 65536) throw new Error('Copper 源码超过 64 KB');
        const ptr = this.exports.copper_src_ptr();
        new Uint8Array(this.exports.memory.buffer, ptr, bytes.length).set(bytes);
        return {ptr, len: bytes.length};
    }

    readOutput () {
        const ptr = this.exports.copper_out_ptr();
        const len = this.exports.copper_out_len();
        if (!len) return '';
        return decoder.decode(new Uint8Array(this.exports.memory.buffer, ptr, len));
    }

    async load (source) {
        await this.init();
        const {ptr, len} = this.writeString(source);
        const code = this.exports.copper_vm_load(ptr, len);
        this.lastOutput = this.readOutput();
        if (code !== 0) {
            this.loaded = false;
            throw new Error(this.lastOutput || 'Copper VM 加载失败');
        }
        this.loaded = true;
        return this;
    }

    call (name) {
        if (!this.loaded) throw new Error('Copper VM 还没有加载');
        const {ptr, len} = this.writeString(name);
        const code = this.exports.copper_vm_call(ptr, len);
        this.lastOutput = this.readOutput();
        if (code !== 0) throw new Error(this.lastOutput || `Copper 函数 ${name} 调用失败`);
        return this.lastOutput;
    }

    callI64 (name, value) {
        if (!this.loaded) throw new Error('Copper VM 还没有加载');
        const {ptr, len} = this.writeString(name);
        const code = this.exports.copper_vm_call_i64(ptr, len, value);
        this.lastOutput = this.readOutput();
        if (code !== 0) throw new Error(this.lastOutput || `Copper 函数 ${name} 调用失败`);
        return this.lastOutput;
    }

    getNumber (name) {
        if (!this.loaded) return NaN;
        const {ptr, len} = this.writeString(name);
        return this.exports.copper_vm_get_global_f64(ptr, len);
    }

    getString (name, fallback = '') {
        if (!this.loaded) return fallback;
        const {ptr, len} = this.writeString(name);
        const code = this.exports.copper_vm_get_global_str(ptr, len);
        if (code !== 0) return fallback;
        return this.readOutput();
    }

    hasFunction (name) {
        if (!this.loaded) return false;
        const {ptr, len} = this.writeString(name);
        return this.exports.copper_vm_has_fn(ptr, len) === 1;
    }

    setNumber (name, value) {
        if (!this.loaded) return false;
        const {ptr, len} = this.writeString(name);
        return this.exports.copper_vm_set_global_f64(ptr, len, value) === 0;
    }

    setInteger (name, value) {
        if (!this.loaded) return false;
        const {ptr, len} = this.writeString(name);
        return this.exports.copper_vm_set_global_i64(ptr, len, value) === 0;
    }

    setString (name, value) {
        if (!this.loaded) return false;
        const nameBytes = this.writeString(name);
        const valueBytes = encoder.encode(String(value == null ? '' : value));
        // The source buffer is 64 KB and is reused; write the value after the
        // name so both slices stay valid for the call.
        let valuePtr = nameBytes.ptr + nameBytes.len;
        if (valuePtr + valueBytes.length > 65536) {
            valuePtr = 0;
            new Uint8Array(this.exports.memory.buffer, valuePtr, valueBytes.length).set(valueBytes);
        } else {
            new Uint8Array(this.exports.memory.buffer, valuePtr, valueBytes.length).set(valueBytes);
        }
        return this.exports.copper_vm_set_global_str(
            nameBytes.ptr, nameBytes.len, valuePtr, valueBytes.length
        ) === 0;
    }

    dispose () {
        if (this.exports) this.exports.copper_vm_dispose();
        this.loaded = false;
    }
}

export {CopperVM};
