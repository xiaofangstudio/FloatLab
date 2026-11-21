// Copper 嵌入层冒烟：不装环境，直接用 Node 跑 .wasm
import fs from 'node:fs';

const wasmPath = new URL('./copper-wasm/target/wasm32-unknown-unknown/release/copper_wasm.wasm', import.meta.url);
const bytes = fs.readFileSync(wasmPath);
const { instance } = await WebAssembly.instantiate(bytes, {});
const ex = instance.exports;
console.log('exports:', Object.keys(ex).join(', '));

function run(src) {
  const enc = new TextEncoder().encode(src);
  const ptr = ex.copper_src_ptr();
  new Uint8Array(ex.memory.buffer, ptr, enc.length).set(enc);
  const code = ex.copper_run(ptr, enc.length);
  const outPtr = ex.copper_out_ptr();
  const outLen = ex.copper_out_len();
  const out = new TextDecoder().decode(new Uint8Array(ex.memory.buffer, outPtr, outLen));
  return { code, out };
}

const cases = [
  ['基础输出', 'print("ok")'],
  ['中文标识符', 'str 名字 = "小方"\nprint(join("你好，", 名字))'],
  ['指针', 'int x = 7\nptr p = &x\n*p = 9\nprint(x)'],
  ['函数与类', 'fn add(a, b)\n    return a + b\nprint(add(2, 3))'],
  ['错误定位', 'print(1 + )'],
];

let pass = 0;
for (const [name, src] of cases) {
  const r = run(src);
  const ok = name === '错误定位' ? r.code === 1 : r.code === 0;
  if (ok) pass++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  code=${r.code} out=${JSON.stringify(r.out)}`);
}
console.log(`\n${pass}/${cases.length} 通过，wasm ${(bytes.length / 1024).toFixed(1)} KB`);
process.exit(pass === cases.length ? 0 : 1);
