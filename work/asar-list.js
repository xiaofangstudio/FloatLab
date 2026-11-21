// 读取 Electron asar 头部，打印目录结构（只读，不解包）
const fs = require('fs');
const asarPath = process.argv[2];
const maxDepth = Number(process.argv[3] || 1);

const fd = fs.openSync(asarPath, 'r');
const head = Buffer.alloc(16);
fs.readSync(fd, head, 0, 16, 0);
// Pickle: [4][payloadSize][jsonSize][strLen][JSON...]
const jsonSize = head.readUInt32LE(12);
const jbuf = Buffer.alloc(jsonSize);
fs.readSync(fd, jbuf, 0, jsonSize, 16);
const header = JSON.parse(jbuf.toString('utf8'));
const dataStart = 16 + jsonSize + ((4 - (jsonSize % 4)) % 4);

function walk(node, prefix, depth) {
  const entries = Object.entries(node.files || {});
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  const dirs = entries.filter(([, v]) => v.files);
  const files = entries.filter(([, v]) => !v.files);
  const agg = {};
  for (const [name, v] of dirs) {
    let total = 0;
    (function sum(n) {
      for (const [, c] of Object.entries(n.files || {})) {
        if (c.files) sum(c); else total += Number(c.size || 0);
      }
    })(v);
    agg[name] = { dir: true, size: total, count: 0 };
    (function cnt(n) {
      for (const [, c] of Object.entries(n.files || {})) {
        if (c.files) cnt(c); else agg[name].count++;
      }
    })(v);
  }
  for (const [name, v] of files) agg[name] = { dir: false, size: Number(v.size || 0) };

  const rows = Object.entries(agg).sort((a, b) => b[1].size - a[1].size);
  for (const [name, info] of rows) {
    const mb = (info.size / 1048576).toFixed(2);
    if (info.dir) {
      console.log(`${prefix}${name}/  [${mb} MB, ${info.count} 文件]`);
      if (depth < maxDepth) walk(node.files[name], prefix + '  ', depth + 1);
    } else {
      console.log(`${prefix}${name}  ${mb} MB`);
    }
  }
}

console.log(`asar 头 ${jsonSize} 字节，数据区起点 ${dataStart}`);
console.log('---');
walk(header, '', 1);
fs.closeSync(fd);
