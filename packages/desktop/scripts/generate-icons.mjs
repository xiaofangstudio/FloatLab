/**
 * 生成 FloatLab 桌面版应用图标（32x32.png、128x128.png、128x128@2x.png、icon.ico）。
 * 图案：青→蓝渐变圆角方块 + 白色「F」+ 右下浮点；网页 favicon 使用同一个图形。
 * 纯 Node 内置 zlib 实现，无第三方原生图像依赖。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const iconsDir = path.resolve(here, '..', 'src-tauri', 'icons');
fs.mkdirSync(iconsDir, {recursive: true});

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
}
const crc32 = buf => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
};

const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
};

const encodePng = (width, height, rgba) => {
    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    const raw = Buffer.alloc((width * 4 + 1) * height);
    for (let y = 0; y < height; y++) {
        const rowStart = y * (width * 4 + 1);
        raw[rowStart] = 0;
        rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
    }
    const idat = zlib.deflateSync(raw, {level: 9});
    return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
};

const smoothstep = (e0, e1, x) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
};

const blendOver = (dst, r, g, b, a) => {
    const srcA = a;
    const dstA = dst[3];
    const outA = srcA + dstA * (1 - srcA);
    if (outA <= 0) return;
    dst[0] = (r * srcA + dst[0] * dstA * (1 - srcA)) / outA;
    dst[1] = (g * srcA + dst[1] * dstA * (1 - srcA)) / outA;
    dst[2] = (b * srcA + dst[2] * dstA * (1 - srcA)) / outA;
    dst[3] = outA;
};

const sdRoundRect = (x, y, x0, y0, x1, y1, r) => {
    const qx = Math.abs(x - (x0 + x1) / 2) - ((x1 - x0) / 2 - r);
    const qy = Math.abs(y - (y0 + y1) / 2) - ((y1 - y0) / 2 - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};

/** 6x6 超采样光栅化 FloatLab 品牌图标（坐标系 0..32）。 */
const renderIcon = size => {
    const rgba = Buffer.alloc(size * size * 4);
    const samples = 6;
    const inv = 1 / samples;
    const aa = (32 / size) * 0.55;

    for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
            let accR = 0, accG = 0, accB = 0, accA = 0;
            for (let sy = 0; sy < samples; sy++) {
                for (let sx = 0; sx < samples; sx++) {
                    const x = ((px + (sx + 0.5) * inv) / size) * 32;
                    const y = ((py + (sy + 0.5) * inv) / size) * 32;

                    // 圆角矩形底（#00D0F8 → #1B6DFF 对角渐变）
                    const sdRect = sdRoundRect(x, y, 0, 0, 32, 32, 9);
                    const bgA = 1 - smoothstep(-aa, aa, sdRect);
                    if (bgA <= 0) continue;
                    const t = Math.max(0, Math.min(1, (x + y) / 64));
                    const r = 0 + (27 - 0) * t;
                    const g = 208 + (109 - 208) * t;
                    const b = 248 + (255 - 248) * t;

                    // 白色 F：竖干 + 顶横 + 中横，圆角端头
                    const fStem = sdRoundRect(x, y, 8.7, 7.9, 14.1, 24.1, 2.35);
                    const fTop = sdRoundRect(x, y, 13.3, 7.9, 23.5, 12.7, 2.35);
                    const fMid = sdRoundRect(x, y, 13.3, 13.9, 20.3, 18.7, 2.35);
                    // 右下角那颗浮点，给「Float」一点悬浮感
                    const fDot = sdRoundRect(x, y, 21.1, 20.3, 24.3, 23.5, 1.0);
                    const sdGlyph = Math.min(fStem, fTop, fMid, fDot);
                    const glyphA = 1 - smoothstep(-aa, aa, sdGlyph);

                    const cr = r + (255 - r) * glyphA;
                    const cg = g + (255 - g) * glyphA;
                    const cb = b + (255 - b) * glyphA;
                    const ca = bgA;

                    accR += cr * ca;
                    accG += cg * ca;
                    accB += cb * ca;
                    accA += ca;
                }
            }
            const n = samples * samples;
            const outA = accA / n;
            const idx = (py * size + px) * 4;
            if (outA > 0) {
                rgba[idx] = Math.round(accR / accA);
                rgba[idx + 1] = Math.round(accG / accA);
                rgba[idx + 2] = Math.round(accB / accA);
                rgba[idx + 3] = Math.round(outA * 255);
            }
        }
    }
    return encodePng(size, size, rgba);
};

const encodeIco = pngEntries => {
    const count = pngEntries.length;
    const header = Buffer.alloc(6);
    header.writeUInt16LE(0, 0);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(count, 4);

    let offset = 6 + count * 16;
    const dirs = [];
    for (const {size, data} of pngEntries) {
        const dir = Buffer.alloc(16);
        dir[0] = size >= 256 ? 0 : size;
        dir[1] = size >= 256 ? 0 : size;
        dir[2] = 0;
        dir[3] = 0;
        dir.writeUInt16LE(1, 4);
        dir.writeUInt16LE(32, 6);
        dir.writeUInt32LE(data.length, 8);
        dir.writeUInt32LE(offset, 12);
        dirs.push(dir);
        offset += data.length;
    }
    return Buffer.concat([header, ...dirs, ...pngEntries.map(e => e.data)]);
};

const png16 = renderIcon(16);
const png32 = renderIcon(32);
const png48 = renderIcon(48);
const png128 = renderIcon(128);
const png256 = renderIcon(256);

fs.writeFileSync(path.join(iconsDir, '32x32.png'), png32);
fs.writeFileSync(path.join(iconsDir, '128x128.png'), png128);
fs.writeFileSync(path.join(iconsDir, '128x128@2x.png'), png256);
fs.writeFileSync(path.join(iconsDir, 'icon.png'), png256);
fs.writeFileSync(
    path.join(iconsDir, 'icon.ico'),
    encodeIco([
        {size: 16, data: png16},
        {size: 32, data: png32},
        {size: 48, data: png48},
        {size: 128, data: png128},
        {size: 256, data: png256}
    ])
);

console.log(`generated desktop icons in ${iconsDir}`);
