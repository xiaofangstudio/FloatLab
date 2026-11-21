// 从 asar 中按路径前缀提取文件（只读 asar，不改动源）
const fs = require('fs');
const path = require('path');

const [, , asarPath, prefix, outDir, brFlag] = process.argv;
if (!asarPath || !prefix || !outDir) {
  console.log('用法: node asar-extract.js <asar> <前缀路径> <输出目录> [--br]');
  process.exit(1);
}
const unbr = brFlag === '--br';
const zlib = require('zlib');

const fd = fs.openSync(asarPath, 'r');
const head = Buffer.alloc(16);
fs.readSync(fd, head, 0, 16, 0);
const jsonSize = head.readUInt32LE(12);
const jbuf = Buffer.alloc(jsonSize);
fs.readSync(fd, jbuf, 0, jsonSize, 16);
const header = JSON.parse(jbuf.toString('utf8'));
const dataStart = 16 + jsonSize + ((4 - (jsonSize % 4)) % 4);

const all = [];
(function collect(node, cur) {
  for (const [name, v] of Object.entries(node.files || {})) {
    const p = cur + '/' + name;
    if (v.files) collect(v, p);
    else all.push({ p, offset: Number(v.offset), size: Number(v.size) });
  }
})(header, '');

const norm = '/' + prefix.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
const targets = all.filter((f) => f.p === norm || f.p.startsWith(norm + '/'));

let count = 0;
let bytes = 0;
for (const f of targets) {
  let rel = f.p.slice(norm.length).replace(/^\//, '') || path.basename(f.p);
  if (unbr && rel.endsWith('.br')) rel = rel.slice(0, -3);
  const out = path.join(outDir, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const buf = Buffer.alloc(f.size);
  fs.readSync(fd, buf, 0, f.size, dataStart + f.offset);
  let data = buf;
  if (unbr && f.p.endsWith('.br')) {
    try {
      data = zlib.brotliDecompressSync(buf);
    } catch (e) {
      console.log(`  解压失败 ${f.p}: ${e.message}`);
    }
  }
  fs.writeFileSync(out, data);
  count++;
  bytes += data.length;
}
fs.closeSync(fd);
console.log(`提取 ${count} 个文件，共 ${(bytes / 1048576).toFixed(2)} MB -> ${outDir}`);
