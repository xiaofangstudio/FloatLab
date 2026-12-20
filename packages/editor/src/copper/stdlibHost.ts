/**
 * Copper 标准库 / COGame 的浏览器宿主实现。
 *
 * wasm 里没有文件系统、真实时钟、正则回溯和原生窗口，所以 Rust 内核在 wasm 目标下把
 * time / random / os / re / ui / net 以及 COGame / COGL / CMO 这些库调用转发到
 * `__std__<库>.<函数>`，在这里用浏览器 API 实现。桌面原生内核仍走 Rust 原版。
 */

type Args = unknown[];

const err = (message: string): never => {
    throw new Error(message);
};

const num = (v: unknown, d = 0): number => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v === null || v === undefined) return d;
    const n = Number(String(v));
    return Number.isFinite(n) ? n : d;
};

const int = (v: unknown, d = 0): number => Math.trunc(num(v, d));
const str = (v: unknown): string => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number' && Number.isInteger(v)) return String(v);
    return String(v);
};

const need = (a: Args, n: number, name: string): void => {
    if (a.length < n) err(`${name} 需要 ${n} 个参数，得到 ${a.length} 个`);
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

const fmtTime = (ts: number, fmt: string): string => {
    const d = new Date(ts * 1000);
    const parts: Record<string, number> = {
        Y: d.getFullYear(), M: d.getMonth() + 1, D: d.getDate(),
        H: d.getHours(), m: d.getMinutes(), S: d.getSeconds()
    };
    return fmt.replace(/([YMDHm])\1*|S{1,2}/g, (m0) => {
        const c = m0[0];
        if (c === 'S') {
            const v = parts.S;
            return m0.length >= 2 ? pad2(v) : String(v);
        }
        const v = parts[c] ?? 0;
        return m0.length >= 2 ? pad2(v) : String(v);
    });
};

const parseTime = (text: string): number => {
    const cleaned = text.trim().replace('T', ' ');
    const [datePart, timePart = '00:00:00'] = cleaned.split(/\s+/);
    const [y, mo, d] = datePart.split('-').map((x) => parseInt(x, 10));
    if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) {
        err(`time.parse 认不出这个时间：${text}（要写成 2026-11-03 20:44:01）`);
    }
    const [h = 0, mi = 0, s = 0] = timePart.split(':').map((x) => parseFloat(x) || 0);
    return new Date(y, mo - 1, d, h, mi, s).getTime() / 1000;
};

/* ───────────── random：xorshift64*，和 Rust 版一致 ───────────── */
let rngState = 0n;
const MASK64 = (1n << 64n) - 1n;
const rngNext = (): bigint => {
    let x = rngState;
    if (x === 0n) {
        x = (BigInt(Date.now()) * 1000000n + BigInt(Math.floor(Math.random() * 1e6)) | 1n) & MASK64;
    }
    x ^= x >> 12n;
    x ^= (x << 25n) & MASK64;
    x ^= x >> 27n;
    rngState = x & MASK64;
    return (rngState * 0x2545F4914F6CDD1Dn) & MASK64;
};
const rngFloat = (): number => Number(rngNext() >> 11n) / Number(1n << 53n);

const randomLib = (f: string, a: Args): unknown => {
    switch (f) {
        case 'seed': need(a, 1, 'random.seed'); rngState = BigInt(int(a[0])) & MASK64; if (rngState === 0n) rngState = 1n; return null;
        case 'rand': {
            need(a, 2, 'random.rand');
            let x = int(a[0]), y = int(a[1]);
            if (x > y) [x, y] = [y, x];
            const span = Math.max(1, y - x + 1);
            return x + Math.floor(rngFloat() * span);
        }
        case 'float': return rngFloat();
        case 'choice': {
            need(a, 1, 'random.choice');
            const list = Array.isArray(a[0]) ? a[0] : err('random.choice 需要列表');
            if (!list.length) err('random.choice：空列表没得选');
            return list[Math.floor(rngFloat() * list.length) % list.length];
        }
        case 'shuffle': {
            const list = Array.isArray(a[0]) ? [...a[0]] : err('random.shuffle 需要列表');
            for (let i = list.length - 1; i > 0; i--) {
                const j = Math.floor(rngFloat() * (i + 1)) % (i + 1);
                [list[i], list[j]] = [list[j], list[i]];
            }
            return list;
        }
        case 'sample': {
            need(a, 2, 'random.sample');
            const pool = Array.isArray(a[0]) ? [...a[0]] : err('random.sample 需要列表');
            const k = int(a[1]);
            if (k < 0 || k > pool.length) err(`random.sample：要从 ${pool.length} 项里抽 ${k} 个，数量不对`);
            const out: unknown[] = [];
            for (let i = 0; i < k; i++) {
                const j = i + (Math.floor(rngFloat() * (pool.length - i)) % (pool.length - i));
                [pool[i], pool[j]] = [pool[j], pool[i]];
                out.push(pool[i]);
            }
            return out;
        }
        case 'gauss': {
            need(a, 2, 'random.gauss');
            let u1 = rngFloat();
            if (u1 <= 0) u1 = 1e-12;
            const u2 = rngFloat();
            const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
            return num(a[0]) + num(a[1]) * z;
        }
        case 'weighted': {
            need(a, 2, 'random.weighted');
            const items = Array.isArray(a[0]) ? a[0] : err('random.weighted 第一个参数要列表');
            const weights = Array.isArray(a[1]) ? a[1] : err('random.weighted 第二个参数要列表');
            if (items.length !== weights.length) err('random.weighted：值和权重数量要一样');
            let total = 0;
            for (const w of weights) {
                const n = num(w);
                if (n < 0) err('random.weighted 的权重不能是负数');
                total += n;
            }
            if (total <= 0) err('random.weighted 的权重加起来要大于 0');
            let pick = rngFloat() * total;
            for (let i = 0; i < weights.length; i++) {
                pick -= num(weights[i]);
                if (pick <= 0) return items[i];
            }
            return items[items.length - 1];
        }
        default: return err(`random 里没有这个函数：random.${f}`);
    }
};

/* ───────────── 虚拟文件系统（桌面端映射到真实文件，浏览器里保存在内存 + localStorage） ───────────── */
const vfs = new Map<string, Uint8Array>();
const VFS_KEY = 'floatlab.copper.vfs.v1';
const normPath = (p: string): string => {
    const abs = p.startsWith('/');
    const parts: string[] = [];
    for (const seg of p.replace(/\\/g, '/').split('/')) {
        if (!seg || seg === '.') continue;
        if (seg === '..') parts.pop();
        else parts.push(seg);
    }
    return (abs ? '/' : '') + parts.join('/');
};
try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(VFS_KEY) : null;
    if (saved) {
        const obj = JSON.parse(saved) as Record<string, string>;
        for (const [k, v] of Object.entries(obj)) {
            const bin = atob(v);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            vfs.set(k, bytes);
        }
    }
} catch { /* ignore */ }
let saveVfsTimer = 0;
const persistVfs = (): void => {
    if (typeof localStorage === 'undefined') return;
    if (saveVfsTimer) return;
    saveVfsTimer = setTimeout(() => {
        saveVfsTimer = 0;
        try {
            const obj: Record<string, string> = {};
            let total = 0;
            for (const [k, bytes] of vfs) {
                total += bytes.length;
                if (total > 1_500_000) break;
                let s = '';
                for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
                obj[k] = btoa(s);
            }
            localStorage.setItem(VFS_KEY, JSON.stringify(obj));
        } catch { /* ignore quota */ }
    }, 400) as unknown as number;
};
const enc = new TextEncoder();
const dec = new TextDecoder();
const readBytes = (p: string): Uint8Array => {
    const v = vfs.get(normPath(p));
    if (!v) err(`os.readfile 找不到文件「${p}」`);
    return v as Uint8Array;
};
const writeBytes = (p: string, data: Uint8Array, append = false): number => {
    const k = normPath(p);
    let out = data;
    if (append) {
        const old = vfs.get(k) ?? new Uint8Array(0);
        out = new Uint8Array(old.length + data.length);
        out.set(old, 0);
        out.set(data, old.length);
    }
    vfs.set(k, out);
    persistVfs();
    return out.length;
};

const basename = (p: string): string => {
    const q = p.replace(/\\/g, '/').replace(/\/+$/, '');
    return q.split('/').pop() ?? '';
};
const dirname = (p: string): string => {
    const q = p.replace(/\\/g, '/').replace(/\/+$/, '');
    const i = q.lastIndexOf('/');
    return i < 0 ? '.' : i === 0 ? '/' : q.slice(0, i);
};
const extname = (p: string): string => {
    const b = basename(p);
    const i = b.lastIndexOf('.');
    return i <= 0 ? '' : b.slice(i);
};
const pathjoin = (a: Args): string => {
    const parts = a.map((x) => str(x)).filter((x) => x !== '');
    if (!parts.length) return '';
    const abs = parts[0].startsWith('/');
    let out = parts.join('/').replace(/\\/g, '/').replace(/\/+/g, '/');
    if (abs && !out.startsWith('/')) out = '/' + out;
    return normPath(out);
};

const osLib = (f: string, a: Args): unknown => {
    switch (f) {
        case 'readfile': need(a, 1, 'os.readfile'); return dec.decode(readBytes(str(a[0])));
        case 'writefile': need(a, 2, 'os.writefile'); return writeBytes(str(a[0]), typeof a[1] === 'string' ? enc.encode(a[1]) : new Uint8Array((a[1] as number[]) ?? []));
        case 'appendfile': need(a, 2, 'os.appendfile'); return writeBytes(str(a[0]), typeof a[1] === 'string' ? enc.encode(a[1]) : new Uint8Array((a[1] as number[]) ?? []), true);
        case 'hasfile': case 'exists': {
            need(a, 1, `os.${f}`);
            const p = normPath(str(a[0]));
            return vfs.has(p) || [...vfs.keys()].some((k) => k.startsWith(p.endsWith('/') ? p : p + '/'));
        }
        case 'isfile': need(a, 1, 'os.isfile'); return vfs.has(normPath(str(a[0])));
        case 'isdir': {
            need(a, 1, 'os.isdir');
            const p = normPath(str(a[0])).replace(/\/+$/, '');
            return [...vfs.keys()].some((k) => k.startsWith(p + '/'));
        }
        case 'filesize': need(a, 1, 'os.filesize'); return readBytes(str(a[0])).length;
        case 'listdir': {
            need(a, 1, 'os.listdir');
            const p = normPath(str(a[0])).replace(/\/+$/, '');
            const pre = p === '' || p === '/' ? '' : p + '/';
            const seen = new Set<string>();
            for (const k of vfs.keys()) {
                if (k.startsWith(pre)) {
                    const rest = k.slice(pre.length);
                    if (rest) seen.add(rest.split('/')[0] + (rest.includes('/') ? '/' : ''));
                }
            }
            return [...seen].sort();
        }
        case 'makedir': need(a, 1, 'os.makedir'); return true;
        case 'removedir': case 'removefile': {
            need(a, 1, `os.${f}`);
            const p = normPath(str(a[0]));
            let n = 0;
            if (f === 'removefile') { n = vfs.delete(p) ? 1 : 0; }
            else {
                for (const k of [...vfs.keys()]) if (k === p || k.startsWith(p + '/')) { vfs.delete(k); n++; }
            }
            persistVfs();
            return n > 0;
        }
        case 'renamefile': {
            need(a, 2, 'os.renamefile');
            const from = normPath(str(a[0])), to = normPath(str(a[1]));
            const v = vfs.get(from);
            if (!v) return false;
            vfs.delete(from); vfs.set(to, v); persistVfs();
            return true;
        }
        case 'cwd': return '/';
        case 'chdir': return true;
        case 'getenv': return '';
        case 'setenv': return null;
        case 'pathjoin': return pathjoin(a);
        case 'basename': need(a, 1, 'os.basename'); return basename(str(a[0]));
        case 'dirname': need(a, 1, 'os.dirname'); return dirname(str(a[0]));
        case 'extname': need(a, 1, 'os.extname'); return extname(str(a[0]));
        case 'abspath': need(a, 1, 'os.abspath'); { const p = normPath(str(a[0])); return p.startsWith('/') ? p : '/' + p; }
        case 'tempdir': return '/tmp';
        case 'homedir': return '/home/user';
        case 'copyfile': need(a, 2, 'os.copyfile'); { const d = readBytes(str(a[0])); writeBytes(str(a[1]), d); return true; }
        case 'mtime': return Math.floor(Date.now() / 1000);
        case 'args': return [];
        case 'pid': return 1;
        case 'exit': return null;
        case 'platform': return 'web';
        case 'sleep': return null;
        case 'runcmd': return '';
        default: return err(`os 里没有这个函数：os.${f}`);
    }
};

/* ───────────── re ───────────── */
const makeRe = (pat: string, flags = 'g'): RegExp => {
    try {
        return new RegExp(pat, flags);
    } catch (e) {
        return err(`正则表达式 ${pat} 写错了：${String(e)}`);
    }
};
const reLib = (f: string, a: Args): unknown => {
    switch (f) {
        case 'test': need(a, 2, 're.test'); return makeRe(str(a[0]), '').test(str(a[1]));
        case 'findall': {
            need(a, 2, 're.findall');
            const re = makeRe(str(a[0]), 'g');
            const out: string[] = [];
            let m: RegExpExecArray | null;
            while ((m = re.exec(str(a[1]))) !== null) {
                out.push(m.length > 1 ? (m[1] ?? '') : m[0]);
                if (m[0].length === 0) re.lastIndex++;
            }
            return out;
        }
        case 'replace': need(a, 3, 're.replace'); return str(a[2]).replace(makeRe(str(a[0]), 'g'), str(a[1]));
        case 'split': need(a, 2, 're.split'); return str(a[1]).split(makeRe(str(a[0]), ''));
        case 'search': case 'match': {
            need(a, 2, 're.search');
            const text = str(a[1]);
            const m = makeRe(str(a[0]), '').exec(text);
            if (!m) return null;
            const idx = text.indexOf(m[0]);
            return { text: m[0], start: idx, end: idx + m[0].length, groups: m.slice(1).map((x) => x ?? '') };
        }
        case 'escape': need(a, 1, 're.escape'); return str(a[0]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        default: return err(`re 里没有这个函数：re.${f}`);
    }
};

/* ───────────── time / ui / net ───────────── */
const timeLib = (f: string, a: Args): unknown => {
    const now = (): number => Date.now() / 1000;
    switch (f) {
        case 'now': return fmtTime(now(), 'YYYY-MM-DD HH:mm:ss');
        case 'timestamp': return now();
        case 'millis': case 'mark': return Date.now();
        case 'sleep': return null; // 积木里的等待走 __h_wait，不会卡死 UI
        case 'since': need(a, 1, 'time.since'); return (Date.now() - num(a[0])) / 1000;
        case 'format': need(a, 1, 'time.format'); return fmtTime(num(a[0]), a.length > 1 ? str(a[1]) : 'YYYY-MM-DD HH:mm:ss');
        case 'parse': need(a, 1, 'time.parse'); return parseTime(str(a[0]));
        case 'parts': {
            const d = new Date((a.length ? num(a[0]) : now()) * 1000);
            const start = new Date(d.getFullYear(), 0, 0);
            const yearday = Math.floor((d.getTime() - start.getTime()) / 86400000);
            return {
                year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(),
                hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds(),
                weekday: d.getDay(), yearday
            };
        }
        case 'add': need(a, 2, 'time.add'); return num(a[0]) + num(a[1]);
        case 'diff': need(a, 2, 'time.diff'); return num(a[1]) - num(a[0]);
        case 'iso': return fmtTime(a.length ? num(a[0]) : now(), 'YYYY-MM-DDTHH:mm:ss');
        default: return err(`time 里没有这个函数：time.${f}`);
    }
};

const consoleLines: string[] = [];
const uiLib = (f: string, a: Args): unknown => {
    switch (f) {
        case 'clear': consoleLines.length = 0; return null;
        case 'clear_line': return null;
        case 'color': return str(a[1] ?? '');
        case 'progress': return null;
        case 'menu': return int(a[0] ?? 0);
        case 'input': return '';
        case 'table': return '';
        case 'bar': {
            const v = num(a[0]), max = num(a[1], 100);
            const n = Math.max(0, Math.min(30, Math.round((max ? v / max : 0) * 30)));
            return '[' + '#'.repeat(n) + '-'.repeat(30 - n) + ']';
        }
        case 'title': return str(a[0]);
        case 'spinner': return null;
        default: return err(`ui 里没有这个函数：ui.${f}`);
    }
};

const urlEncode = (s: string): string => encodeURIComponent(s).replace(/%20/g, '+').replace(/[!'()*~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const urlDecode = (s: string): string => {
    try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; }
};
const syncRequest = (method: string, url: string, body?: string): string => {
    const xhr = new XMLHttpRequest();
    try {
        xhr.open(method, url, false);
        if (body !== undefined) xhr.setRequestHeader('Content-Type', 'text/plain;charset=utf-8');
        xhr.send(body ?? null);
    } catch (e) {
        err(`网络请求失败：${String(e)}（浏览器跨域限制，可在桌面版或同源地址调用）`);
    }
    if (xhr.status >= 400) err(`HTTP ${xhr.status}：${url}`);
    return xhr.responseText;
};
const netLib = (f: string, a: Args): unknown => {
    switch (f) {
        case 'fetch': need(a, 1, 'net.fetch'); return syncRequest('GET', str(a[0]));
        case 'post': need(a, 2, 'net.post'); return syncRequest('POST', str(a[0]), str(a[1]));
        case 'request': {
            need(a, 2, 'net.request');
            const method = str(a[0]).toUpperCase();
            const body = method === 'GET' ? syncRequest('GET', str(a[1])) : syncRequest(method, str(a[1]), str(a[2] ?? ''));
            return { code: 200, body, headers: {} };
        }
        case 'download': {
            need(a, 2, 'net.download');
            const body = syncRequest('GET', str(a[0]));
            writeBytes(str(a[1]), enc.encode(body));
            return true;
        }
        case 'encode': need(a, 1, 'net.encode'); return urlEncode(str(a[0]));
        case 'decode': need(a, 1, 'net.decode'); return urlDecode(str(a[0]));
        case 'query': {
            need(a, 1, 'net.query');
            const q = str(a[0]).split('?')[1] ?? '';
            const out: Record<string, string> = {};
            for (const pair of q.split('&')) {
                if (!pair) continue;
                const [k, ...rest] = pair.split('=');
                out[urlDecode(k)] = urlDecode(rest.join('='));
            }
            return out;
        }
        case 'ip': return '127.0.0.1';
        case 'listen': return 1;
        case 'server_close': return null;
        default: return err(`net 里没有这个函数：net.${f}`);
    }
};

/* ───────────── 图形/游戏宿主 ───────────── */
type GameMode = '2d' | '3d' | 'cogl' | 'cmo';

interface GameSurface {
    mode: GameMode;
    host: HTMLDivElement;
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    w: number;
    h: number;
    running: boolean;
    title: string;
    frame: number;
    lastFlush: number;
    fps: number;
}

let surface: GameSurface | null = null;
const keyDown = new Set<string>();
const keyPressed = new Set<string>();
const mouseState = { x: 0, y: 0, down: false, clicked: false, right: false, rightClicked: false, wheel: 0, dx: 0, dy: 0, locked: false, lastX: 0, lastY: 0 };
const normKey = (k: string): string => {
    const s = k.toLowerCase();
    if (s === ' ') return 'space';
    if (s === 'arrowup' || s === 'arrowdown' || s === 'arrowleft' || s === 'arrowright') return s;
    return s.length === 1 ? s : s.replace('arrow', '');
};
if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
        if (!surface?.running) return;
        const k = normKey(e.key);
        if (!keyDown.has(k)) keyPressed.add(k);
        keyDown.add(k);
        if (surface.host.contains(document.activeElement) || surface.mode) {
            // 只在游戏打开时拦截方向键/空格，避免滚动页面/触发编辑器快捷键
            if (['space', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
        }
    }, true);
    window.addEventListener('keyup', (e) => { keyDown.delete(normKey(e.key)); }, true);
    window.addEventListener('blur', () => { keyDown.clear(); mouseState.down = false; });
}

const ensureSurface = (mode: GameMode, w = 640, h = 360, title = 'FloatLab Game'): GameSurface => {
    if (surface && surface.mode !== mode) {
        surface.host.remove();
        surface = null;
    }
    if (!surface) {
        if (typeof document === 'undefined') err('当前环境没有浏览器画面，无法运行图形库');
        const container = document.createElement('div');
        container.className = 'fl-cogame-overlay';
        container.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(8,12,20,.82);backdrop-filter:blur(6px);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;font-family:system-ui,sans-serif;';
        const bar = document.createElement('div');
        bar.style.cssText = 'display:flex;align-items:center;gap:10px;color:#e2e8f0;font-size:13px;';
        const label = document.createElement('span');
        label.textContent = title;
        const closeBtn = document.createElement('button');
        closeBtn.textContent = '关闭游戏';
        closeBtn.style.cssText = 'border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#e2e8f0;border-radius:8px;padding:4px 10px;cursor:pointer;';
        closeBtn.onclick = () => closeGame();
        bar.append(label, closeBtn);
        const canvas = document.createElement('canvas');
        canvas.tabIndex = 0;
        canvas.style.cssText = 'max-width:94vw;max-height:82vh;border-radius:14px;box-shadow:0 24px 80px rgba(0,0,0,.55);background:#000;outline:none;touch-action:none;';
        container.append(bar, canvas);
        container.addEventListener('contextmenu', (e) => e.preventDefault());
        document.body.appendChild(container);
        canvas.addEventListener('mousemove', (e) => {
            const r = canvas.getBoundingClientRect();
            const s = surface;
            if (!s) return;
            const x = (e.clientX - r.left) * (s.w / Math.max(1, r.width));
            const y = (e.clientY - r.top) * (s.h / Math.max(1, r.height));
            mouseState.dx += x - mouseState.x;
            mouseState.dy += y - mouseState.y;
            mouseState.x = x; mouseState.y = y;
        });
        canvas.addEventListener('mousedown', (e) => {
            canvas.focus();
            if (e.button === 0) { mouseState.down = true; mouseState.clicked = true; }
            if (e.button === 2) { mouseState.right = true; mouseState.rightClicked = true; }
        });
        window.addEventListener('mouseup', (e) => {
            if (e.button === 0) mouseState.down = false;
            if (e.button === 2) mouseState.right = false;
        });
        canvas.addEventListener('wheel', (e) => { mouseState.wheel += e.deltaY; e.preventDefault(); }, { passive: false });
        const ctx = canvas.getContext('2d');
        if (!ctx) err('浏览器不支持 Canvas 2D');
        surface = {
            mode, host: container, canvas, ctx: ctx as CanvasRenderingContext2D,
            w, h, running: true, title, frame: 0, lastFlush: performance.now(), fps: 0
        };
        canvas.width = w; canvas.height = h;
    }
    surface.mode = mode;
    if (w > 0 && h > 0) {
        surface.w = w; surface.h = h;
        if (surface.canvas.width !== w) surface.canvas.width = w;
        if (surface.canvas.height !== h) surface.canvas.height = h;
    }
    surface.running = true;
    surface.host.style.display = 'flex';
    return surface;
};

const closeGame = (): void => {
    if (surface) {
        surface.running = false;
        surface.host.remove();
        surface = null;
    }
};

const parseColor = (v: unknown, fallback = '#ffffff'): string => {
    if (v === undefined || v === null) return fallback;
    if (typeof v === 'string') {
        const s = v.trim();
        if (/^#[0-9a-f]{6}$/i.test(s) || /^#[0-9a-f]{8}$/i.test(s)) return s;
        if (/^[0-9a-f]{6}$/i.test(s)) return '#' + s;
        return s || fallback;
    }
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    const u = (n >>> 0);
    const a = ((u >>> 24) & 255) / 255;
    const r = (u >>> 16) & 255, g = (u >>> 8) & 255, b = u & 255;
    return `rgba(${r},${g},${b},${a.toFixed(3)})`;
};

const flushGameFrame = (s: GameSurface): void => {
    const now = performance.now();
    const dt = Math.max(0.1, now - s.lastFlush);
    s.lastFlush = now;
    s.fps = 1000 / dt;
    s.frame++;
    keyPressed.clear();
    mouseState.clicked = false;
    mouseState.rightClicked = false;
    mouseState.wheel = 0;
    mouseState.dx = 0;
    mouseState.dy = 0;
};

/* ---------- 2D ---------- */
const G2 = {
    camera: { x: 0, y: 0, zoom: 1 },
    particles: [] as Array<Array<{ x: number; y: number; vx: number; vy: number; life: number; max: number; color: string }>>,
    textures: new Map<number, HTMLCanvasElement | HTMLImageElement>(),
    texSeq: 0,
    reset(w: number, h: number): GameSurface {
        const s = ensureSurface('2d', w, h, 'COGame 2D');
        s.ctx.setTransform(1, 0, 0, 1, 0, 0);
        s.ctx.globalAlpha = 1;
        this.camera = { x: w / 2, y: h / 2, zoom: 1 };
        s.canvas.focus();
        return s;
    },
    applyCamera(s: GameSurface): void {
        const { x, y, zoom } = this.camera;
        s.ctx.setTransform(zoom, 0, 0, zoom, s.w / 2 - x * zoom, s.h / 2 - y * zoom);
    },
    drawTexture(tex: number, x: number, y: number, w: number, h: number, tint: string, rot = 0, frame?: { i: number; fw: number; fh: number; w: number; h: number }): void {
        const s = surface;
        if (!s) return;
        const img = this.textures.get(tex);
        s.ctx.save();
        s.ctx.globalAlpha = 1;
        s.ctx.translate(x + w / 2, y + h / 2);
        if (rot) s.ctx.rotate(rot * Math.PI / 180);
        if (img) {
            if (frame && img instanceof HTMLCanvasElement) {
                const cols = Math.max(1, Math.floor(img.width / frame.fw));
                const cx = frame.i % cols, cy = Math.floor(frame.i / cols);
                s.ctx.drawImage(img, cx * frame.fw, cy * frame.fh, frame.fw, frame.fh, -w / 2, -h / 2, w, h);
            } else {
                s.ctx.drawImage(img, -w / 2, -h / 2, w, h);
            }
        } else {
            s.ctx.fillStyle = tint !== '#ffffff' ? tint : '#38bdf8';
            s.ctx.fillRect(-w / 2, -h / 2, w, h);
        }
        s.ctx.restore();
    }
};

const game2Lib = (f: string, a: Args): unknown => {
    switch (f) {
        case 'open': {
            need(a, 2, 'cogame2.open');
            const s = G2.reset(int(a[0], 640), int(a[1], 360));
            s.ctx.fillStyle = '#000';
            s.ctx.fillRect(0, 0, s.w, s.h);
            return null;
        }
        case 'close': if (surface?.mode === '2d') closeGame(); return null;
        case 'running': return Boolean(surface?.running && surface.mode === '2d');
        case 'begin': {
            G2.reset(a.length >= 2 ? int(a[0], 640) : (surface?.w ?? 640), a.length >= 2 ? int(a[1], 360) : (surface?.h ?? 360));
            return null;
        }
        case 'end': if (surface) flushGameFrame(surface); return null;
        case 'clear': {
            const s = surface ?? G2.reset(640, 360);
            s.ctx.save();
            s.ctx.setTransform(1, 0, 0, 1, 0, 0);
            s.ctx.fillStyle = parseColor(a[0], '#000000');
            s.ctx.fillRect(0, 0, s.w, s.h);
            s.ctx.restore();
            G2.applyCamera(s);
            return null;
        }
        case 'size': return surface ? [surface.w, surface.h] : [0, 0];
        case 'camera': {
            need(a, 2, 'cogame2.camera');
            G2.camera = { x: num(a[0]), y: num(a[1]), zoom: Math.max(0.01, a.length > 2 ? num(a[2], 1) : 1) };
            if (surface) G2.applyCamera(surface);
            return null;
        }
        case 'sprite': need(a, 3, 'cogame2.sprite'); G2.drawTexture(int(a[0]), num(a[1]), num(a[2]), a.length > 4 ? num(a[3], 16) : 16, a.length > 4 ? num(a[4], 16) : 16, '#ffffff'); return null;
        case 'sprite_tint': need(a, 5, 'cogame2.sprite_tint'); G2.drawTexture(int(a[0]), num(a[1]), num(a[2]), num(a[3]), num(a[4]), parseColor(a[5])); return null;
        case 'sprite_rot': need(a, 5, 'cogame2.sprite_rot'); G2.drawTexture(int(a[0]), num(a[1]), num(a[2]), num(a[3]), num(a[4]), '#ffffff', num(a[5])); return null;
        case 'sprite_flip': need(a, 5, 'cogame2.sprite_flip'); G2.drawTexture(int(a[0]), num(a[1]), num(a[2]), num(a[3]), num(a[4]), '#ffffff'); return null;
        case 'sprite_frame': {
            need(a, 6, 'cogame2.sprite_frame');
            const w = num(a[3]), h = num(a[4]);
            G2.drawTexture(int(a[0]), num(a[1]), num(a[2]), w, h, '#ffffff', 0, { i: int(a[5]), fw: a.length > 6 ? num(a[6]) : w, fh: a.length > 7 ? num(a[7]) : h, w, h });
            return null;
        }
        case 'rect': {
            need(a, 4, 'cogame2.rect');
            if (!surface) return null;
            surface.ctx.fillStyle = parseColor(a[4], '#ffffff');
            surface.ctx.fillRect(num(a[0]), num(a[1]), num(a[2]), num(a[3]));
            return null;
        }
        case 'rect_line': {
            need(a, 4, 'cogame2.rect_line');
            if (!surface) return null;
            surface.ctx.strokeStyle = parseColor(a[5], '#ffffff');
            surface.ctx.lineWidth = Math.max(0.5, a.length > 4 ? num(a[4], 1) : 1);
            surface.ctx.strokeRect(num(a[0]), num(a[1]), num(a[2]), num(a[3]));
            return null;
        }
        case 'line': {
            need(a, 4, 'cogame2.line');
            if (!surface) return null;
            surface.ctx.strokeStyle = parseColor(a[4], '#ffffff');
            surface.ctx.lineWidth = Math.max(0.5, a.length > 5 ? num(a[5], 1) : 1);
            surface.ctx.beginPath();
            surface.ctx.moveTo(num(a[0]), num(a[1]));
            surface.ctx.lineTo(num(a[2]), num(a[3]));
            surface.ctx.stroke();
            return null;
        }
        case 'circle': {
            need(a, 3, 'cogame2.circle');
            if (!surface) return null;
            const seg = a.length > 4 ? Math.max(3, int(a[4], 24)) : 24;
            surface.ctx.fillStyle = parseColor(a[3], '#ffffff');
            surface.ctx.beginPath();
            for (let i = 0; i < seg; i++) {
                const t = i / seg * Math.PI * 2;
                const x = num(a[0]) + Math.cos(t) * num(a[2]);
                const y = num(a[1]) + Math.sin(t) * num(a[2]);
                if (i === 0) surface.ctx.moveTo(x, y); else surface.ctx.lineTo(x, y);
            }
            surface.ctx.closePath();
            surface.ctx.fill();
            return null;
        }
        case 'ring': {
            need(a, 3, 'cogame2.ring');
            if (!surface) return null;
            surface.ctx.strokeStyle = parseColor(a[4], '#ffffff');
            surface.ctx.lineWidth = Math.max(0.5, a.length > 3 ? num(a[3], 1) : 1);
            surface.ctx.beginPath();
            surface.ctx.arc(num(a[0]), num(a[1]), num(a[2]), 0, Math.PI * 2);
            surface.ctx.stroke();
            return null;
        }
        case 'triangle': {
            need(a, 6, 'cogame2.triangle');
            if (!surface) return null;
            surface.ctx.fillStyle = parseColor(a[6], '#ffffff');
            surface.ctx.beginPath();
            surface.ctx.moveTo(num(a[0]), num(a[1]));
            surface.ctx.lineTo(num(a[2]), num(a[3]));
            surface.ctx.lineTo(num(a[4]), num(a[5]));
            surface.ctx.closePath();
            surface.ctx.fill();
            return null;
        }
        case 'text': {
            need(a, 3, 'cogame2.text');
            if (!surface) return null;
            const size = Math.max(6, a.length > 3 ? int(a[3], 16) : 16);
            surface.ctx.font = `600 ${size}px "MiSans","Microsoft YaHei UI",sans-serif`;
            surface.ctx.fillStyle = parseColor(a[4], '#ffffff');
            surface.ctx.textBaseline = 'top';
            const align = str(a[5] ?? 'left');
            surface.ctx.textAlign = align === 'center' || align === 'c' || align === 'mid' ? 'center' : align === 'right' || align === 'r' ? 'right' : 'left';
            surface.ctx.fillText(str(a[0]), num(a[1]), num(a[2]));
            surface.ctx.textAlign = 'left';
            return null;
        }
        case 'text_box': {
            need(a, 4, 'cogame2.text_box');
            if (!surface) return null;
            const text = str(a[0]), x = num(a[1]), startY = num(a[2]), maxW = Math.max(10, num(a[3]));
            const size = Math.max(6, a.length > 4 ? int(a[4], 16) : 16);
            const lineH = a.length > 6 ? num(a[6], size * 1.45) : size * 1.45;
            surface.ctx.font = `500 ${size}px "MiSans","Microsoft YaHei UI",sans-serif`;
            surface.ctx.fillStyle = parseColor(a[5], '#ffffff');
            surface.ctx.textBaseline = 'top';
            const lines: string[] = [];
            for (const para of text.split('\n')) {
                let cur = '';
                for (const ch of para) {
                    if (surface.ctx.measureText(cur + ch).width > maxW && cur) {
                        lines.push(cur); cur = ch;
                    } else cur += ch;
                }
                lines.push(cur);
            }
            lines.forEach((line, i) => surface!.ctx.fillText(line, x, startY + i * lineH));
            return lines.length;
        }
        case 'text_width': {
            need(a, 1, 'cogame2.text_width');
            const size = Math.max(6, a.length > 1 ? int(a[1], 16) : 16);
            if (surface) surface.ctx.font = `500 ${size}px "MiSans","Microsoft YaHei UI",sans-serif`;
            return surface ? Math.round(surface.ctx.measureText(str(a[0])).width) : [...str(a[0])].length * size;
        }
        case 'stats': return { fps: surface?.fps ?? 0, frame: surface?.frame ?? 0, draws: 1, w: surface?.w ?? 0, h: surface?.h ?? 0 };
        case 'snapshot': return surface ? surface.canvas.toDataURL('image/png') : '';
        case 'key': case 'down': return keyDown.has(normKey(str(a[0])));
        case 'pressed': return keyPressed.has(normKey(str(a[0])));
        case 'mouse': return [Math.round(mouseState.x), Math.round(mouseState.y)];
        case 'mouse_down': return mouseState.down;
        case 'click': return mouseState.clicked;
        case 'mouse_lock': mouseState.locked = a.length ? Boolean(a[0]) : true; if (mouseState.locked) surface?.canvas.requestPointerLock?.(); else document.exitPointerLock?.(); return null;
        case 'mouse_move': return [Math.round(mouseState.dx), Math.round(mouseState.dy)];
        case 'mright': return mouseState.right;
        case 'rclick': return mouseState.rightClicked;
        case 'wheel': return mouseState.wheel;
        case 'aabb': need(a, 8, 'cogame2.aabb'); return num(a[0]) < num(a[4]) + num(a[6]) && num(a[4]) < num(a[0]) + num(a[2]) && num(a[1]) < num(a[5]) + num(a[7]) && num(a[5]) < num(a[1]) + num(a[3]);
        case 'circle_hit': need(a, 6, 'cogame2.circle_hit'); { const dx = num(a[0]) - num(a[3]), dy = num(a[1]) - num(a[4]), rr = num(a[2]) + num(a[5]); return dx * dx + dy * dy <= rr * rr; }
        case 'point_in': need(a, 6, 'cogame2.point_in'); return num(a[0]) >= num(a[2]) && num(a[0]) <= num(a[2]) + num(a[4]) && num(a[1]) >= num(a[3]) && num(a[1]) <= num(a[3]) + num(a[5]);
        case 'particles': G2.particles.push([]); return G2.particles.length;
        case 'p_emit': {
            need(a, 3, 'cogame2.p_emit');
            const list = G2.particles[Math.max(0, int(a[0]) - 1)];
            if (!list) return null;
            const n = Math.max(1, a.length > 3 ? int(a[3], 8) : 8);
            const speed = a.length > 4 ? num(a[4], 80) : 80;
            const life = a.length > 5 ? num(a[5], 0.8) : 0.8;
            const color = parseColor(a[6], '#ffffff');
            for (let i = 0; i < n; i++) {
                const ang = Math.random() * Math.PI * 2, sp = speed * (0.35 + Math.random() * 0.65);
                list.push({ x: num(a[1]), y: num(a[2]), vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life, max: life, color });
            }
            return null;
        }
        case 'p_update': {
            need(a, 2, 'cogame2.p_update');
            const list = G2.particles[Math.max(0, int(a[0]) - 1)];
            if (!list) return 0;
            const dt = num(a[1], 1 / 60);
            for (let i = list.length - 1; i >= 0; i--) {
                const p = list[i];
                p.life -= dt;
                if (p.life <= 0) { list.splice(i, 1); continue; }
                p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 180 * dt;
                if (surface) {
                    surface.ctx.globalAlpha = Math.max(0, p.life / p.max);
                    surface.ctx.fillStyle = p.color;
                    surface.ctx.beginPath();
                    surface.ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
                    surface.ctx.fill();
                }
            }
            if (surface) surface.ctx.globalAlpha = 1;
            return list.length;
        }
        case 'sound': case 'music': return null;
        case 'stop_sound': return null;
        default: return err(`cogame2 里没有这个函数：${f}`);
    }
};

/* ---------- 3D（COGame3 / COGL 共用一套简化的 Canvas 投影渲染） ---------- */
interface Vec3 { x: number; y: number; z: number }
interface Tri { a: Vec3; b: Vec3; c: Vec3; color: string }
interface G3State {
    cam: Vec3; target: Vec3; fov: number; up: Vec3;
    tris: Tri[]; clearColor: string; light: Vec3; ambient: number; grid: boolean;
    meshes: Map<number, Tri[]>; meshSeq: number;
    stack: Array<{ cam: Vec3; target: Vec3; fov: number }>;
}
const G3: G3State = {
    cam: { x: 0, y: 1.2, z: -5 }, target: { x: 0, y: 0, z: 0 }, fov: 60, up: { x: 0, y: 1, z: 0 },
    tris: [], clearColor: '#0b1020', light: { x: 0.3, y: 1, z: -0.4 }, ambient: 0.45, grid: false,
    meshes: new Map(), meshSeq: 0, stack: []
};
const vsub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const vdot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const vcross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const vnorm = (a: Vec3): Vec3 => { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
const rotY = (p: Vec3, deg: number): Vec3 => {
    const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    return { x: p.x * c - p.z * s, y: p.y, z: p.x * s + p.z * c };
};
const shadeColor = (color: string, k: number): string => {
    const c = parseColor(color);
    const m = /^rgba?\((\d+),(\d+),(\d+)/.exec(c);
    if (m) return `rgb(${Math.round(num(m[1]) * k)},${Math.round(num(m[2]) * k)},${Math.round(num(m[3]) * k)})`;
    const h = c.replace('#', '');
    if (h.length === 6 || h.length === 8) {
        const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
        return `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
    }
    return c;
};
const pushQuad = (tris: Tri[], p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, color: string): void => {
    tris.push({ a: p0, b: p1, c: p2, color }, { a: p0, b: p2, c: p3, color });
};
const addCube = (tris: Tri[], cx: number, cy: number, cz: number, w: number, h: number, d: number, color: string, rot = 0): void => {
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const P = (x: number, y: number, z: number): Vec3 => {
        let p = rotY({ x, y, z }, rot);
        p = { x: p.x + cx, y: p.y + cy, z: p.z + cz };
        return p;
    };
    const v = [P(-hw, -hh, -hd), P(hw, -hh, -hd), P(hw, hh, -hd), P(-hw, hh, -hd), P(-hw, -hh, hd), P(hw, -hh, hd), P(hw, hh, hd), P(-hw, hh, hd)];
    pushQuad(tris, v[0], v[1], v[2], v[3], color);
    pushQuad(tris, v[5], v[4], v[7], v[6], color);
    pushQuad(tris, v[4], v[0], v[3], v[7], color);
    pushQuad(tris, v[1], v[5], v[6], v[2], color);
    pushQuad(tris, v[3], v[2], v[6], v[7], color);
    pushQuad(tris, v[4], v[5], v[1], v[0], color);
};
const addSphere = (tris: Tri[], cx: number, cy: number, cz: number, r: number, color: string, seg = 12): void => {
    for (let lat = 0; lat < seg / 2; lat++) {
        const a0 = Math.PI * lat / (seg / 2), a1 = Math.PI * (lat + 1) / (seg / 2);
        for (let lon = 0; lon < seg; lon++) {
            const b0 = Math.PI * 2 * lon / seg, b1 = Math.PI * 2 * (lon + 1) / seg;
            const P = (a: number, b: number): Vec3 => ({ x: cx + r * Math.sin(a) * Math.cos(b), y: cy + r * Math.cos(a), z: cz + r * Math.sin(a) * Math.sin(b) });
            pushQuad(tris, P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1), color);
        }
    }
};
const project = (p: Vec3, s: GameSurface): { x: number; y: number; z: number } | null => {
    if (Math.hypot(vsub(G3.target, G3.cam).x, vsub(G3.target, G3.cam).y, vsub(G3.target, G3.cam).z) < 1e-5) {
        G3.target = { x: G3.cam.x, y: G3.cam.y, z: G3.cam.z + 1 };
    }
    const f = vnorm(vsub(G3.target, G3.cam));
    const r = vnorm(vcross(f, G3.up));
    const u = vcross(r, f);
    const d = vsub(p, G3.cam);
    const x = vdot(d, r), y = vdot(d, u), z = vdot(d, f);
    if (z <= 0.05) return null;
    const fl = (s.h / 2) / Math.tan((G3.fov * Math.PI / 180) / 2);
    return { x: s.w / 2 + (x / z) * fl, y: s.h / 2 - (y / z) * fl, z };
};
const renderG3 = (s: GameSurface): void => {
    const ctx = s.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = G3.clearColor;
    ctx.fillRect(0, 0, s.w, s.h);
    if (G3.grid) {
        for (let i = -10; i <= 10; i++) {
            const c = i === 0 ? '#475569' : '#1e293b';
            G3.tris.push({ a: { x: i, y: 0, z: -10 }, b: { x: i, y: 0, z: 10 }, c: { x: i + 0.001, y: 0, z: 10 }, color: c });
            G3.tris.push({ a: { x: -10, y: 0, z: i }, b: { x: 10, y: 0, z: i }, c: { x: 10, y: 0, z: i + 0.001 }, color: c });
        }
    }
    const items: Array<{ tri: Tri; z: number; pts: Array<{ x: number; y: number; z: number }> }> = [];
    for (const tri of G3.tris) {
        const pa = project(tri.a, s), pb = project(tri.b, s), pc = project(tri.c, s);
        if (!pa || !pb || !pc) continue;
        items.push({ tri, z: (pa.z + pb.z + pc.z) / 3, pts: [pa, pb, pc] });
    }
    items.sort((a, b) => b.z - a.z);
    const ld = vnorm(G3.light);
    for (const it of items) {
        const n = vnorm(vcross(vsub(it.tri.b, it.tri.a), vsub(it.tri.c, it.tri.a)));
        const ndl = Math.max(0, Math.abs(vdot(n, ld)));
        ctx.fillStyle = shadeColor(it.tri.color, G3.ambient + (1 - G3.ambient) * ndl);
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(it.pts[0].x, it.pts[0].y);
        ctx.lineTo(it.pts[1].x, it.pts[1].y);
        ctx.lineTo(it.pts[2].x, it.pts[2].y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    }
};

const lookAt = (cx: number, cy: number, cz: number, tx: number, ty: number, tz: number): void => {
    G3.cam = { x: cx, y: cy, z: cz };
    G3.target = { x: tx, y: ty, z: tz };
};
const orbit = (yaw: number, pitch: number, dist: number): void => {
    const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
    G3.cam = {
        x: Math.sin(y) * Math.cos(p) * dist,
        y: Math.sin(p) * dist,
        z: Math.cos(y) * Math.cos(p) * dist
    };
    G3.target = { x: 0, y: 0, z: 0 };
};
const game3Lib = (f: string, a: Args): unknown => {
    switch (f) {
        case 'open': {
            need(a, 2, 'cogame3.open');
            const s = ensureSurface('3d', int(a[0], 1280), int(a[1], 720), a[2] ? str(a[2]) : 'COGame 3D');
            G3.tris = [];
            s.canvas.focus();
            return null;
        }
        case 'close': if (surface?.mode === '3d') closeGame(); return null;
        case 'running': return Boolean(surface?.running && surface.mode === '3d');
        case 'size': return surface ? [surface.w, surface.h] : [0, 0];
        case 'begin': {
            const s = ensureSurface('3d', a.length >= 2 ? int(a[0], 1280) : (surface?.w ?? 1280), a.length >= 2 ? int(a[1], 720) : (surface?.h ?? 720));
            s.ctx.setTransform(1, 0, 0, 1, 0, 0);
            G3.tris = [];
            return null;
        }
        case 'end': {
            if (surface) {
                renderG3(surface);
                flushGameFrame(surface);
            }
            return null;
        }
        case 'clear': {
            G3.clearColor = parseColor(a[0], '#0b1020');
            if (surface) { surface.ctx.setTransform(1, 0, 0, 1, 0, 0); surface.ctx.fillStyle = G3.clearColor; surface.ctx.fillRect(0, 0, surface.w, surface.h); }
            return null;
        }
        case 'camera': case 'cam': lookAt(num(a[0]), num(a[1]), num(a[2]), a.length > 5 ? num(a[3]) : 0, a.length > 5 ? num(a[4]) : 0, a.length > 5 ? num(a[5]) : 0); return null;
        case 'look': lookAt(G3.cam.x, G3.cam.y, G3.cam.z, num(a[0]), num(a[1]), num(a[2])); return null;
        case 'orbit': orbit(num(a[0]), num(a[1], 20), num(a[2], 5)); return null;
        case 'fov': G3.fov = Math.max(10, Math.min(150, num(a[0], 60))); return null;
        case 'cam': case 'pos': case 'uv': case 'rgba': case 'normal': case 'emit': case 'tri': case 'quad': return null;
        case 'cube': addCube(G3.tris, num(a[0]), num(a[1]), num(a[2]), num(a[3], 1), num(a[4], 1), num(a[5], 1), parseColor(a[6], '#38bdf8'), num(a[7], 0)); return null;
        case 'plane': {
            const x = num(a[0]), y = num(a[1]), z = num(a[2]), w = num(a[3], 4), d = num(a[4], 4), c = parseColor(a[5], '#334155');
            const P = (dx: number, dz: number): Vec3 => ({ x: x + dx / 2, y, z: z + dz / 2 });
            pushQuad(G3.tris, P(-w, -d), P(w, -d), P(w, d), P(-w, d), c);
            return null;
        }
        case 'sphere': addSphere(G3.tris, num(a[0]), num(a[1]), num(a[2]), num(a[3], 1), parseColor(a[4], '#38bdf8')); return null;
        case 'cylinder': {
            const x = num(a[0]), y = num(a[1]), z = num(a[2]), r = num(a[3], 1), h = num(a[4], 2), c = parseColor(a[5], '#38bdf8');
            const seg = 14;
            for (let i = 0; i < seg; i++) {
                const t0 = Math.PI * 2 * i / seg, t1 = Math.PI * 2 * (i + 1) / seg;
                const p0 = { x: x + Math.cos(t0) * r, y: y - h / 2, z: z + Math.sin(t0) * r };
                const p1 = { x: x + Math.cos(t1) * r, y: y - h / 2, z: z + Math.sin(t1) * r };
                const p2 = { x: p1.x, y: y + h / 2, z: p1.z };
                const p3 = { x: p0.x, y: y + h / 2, z: p0.z };
                pushQuad(G3.tris, p0, p1, p2, p3, c);
            }
            return null;
        }
        case 'grid': G3.grid = a.length ? Boolean(a[0]) : true; return null;
        case 'light': G3.light = { x: num(a[0], 0.3), y: num(a[1], 1), z: num(a[2], 0.4) }; G3.ambient = a.length > 3 ? num(a[3], 0.45) : G3.ambient; return null;
        case 'fog': case 'shadow': case 'pipe': case 'draw_tex': case 'draw_tint': return null;
        case 'mesh': G3.meshSeq++; G3.meshes.set(G3.meshSeq, []); return G3.meshSeq;
        case 'draw': if (surface) renderG3(surface); return null;
        case 'text': return null;
        case 'stats': return { fps: surface?.fps ?? 0, frame: surface?.frame ?? 0, tris: G3.tris.length, draws: 1 };
        case 'snapshot': return surface ? surface.canvas.toDataURL('image/png') : '';
        case 'voxels': case 'bake': case 'obj': case 'gltf':
            // 浏览器宿主暂时不解析外部模型/体素文件：返回空值而不是抛错，脚本可继续运行。
            return null;
        default: return err(`cogame3 里没有这个函数：${f}`);
    }
};

const coglLib = (f: string, a: Args): unknown => {
    switch (f) {
        case 'open': return game3Lib('open', a);
        case 'close': return game3Lib('close', a);
        case 'running': return Boolean(surface?.running);
        case 'begin': return game3Lib('begin', a);
        case 'end': return game3Lib('end', a);
        case 'clear': return game3Lib('clear', a);
        case 'clear_depth': return null;
        case 'draw': return game3Lib('draw', a);
        case 'cube': return game3Lib('cube', a);
        case 'size': return game3Lib('size', a);
        case 'stats': return game3Lib('stats', a);
        case 'snapshot': return game3Lib('snapshot', a);
        case 'light': return game3Lib('light', a);
        case 'fog': case 'fog_off': case 'pace': case 'argv': case 'threads': case 'caps': case 'offline': case 'pump': case 'save': return null;
        case 'frames': return surface?.frame ?? 0;
        case 'pipe': case 'pipe_set': return 1;
        case 'mesh': case 'mesh_clear': case 'chunk_mesh': case 'pos': case 'uv': case 'rgba': case 'normal': case 'emit': case 'tri': case 'quad': case 'mesh_data': case 'ident': case 'mat': case 'persp': case 'ortho': case 'look': case 'trans': case 'scale': case 'rot': case 'mul': case 'mat_get': return 0;
        case 'texture': {
            // 在浏览器里同步返回一个占位纹理号；真正的图片异步补进来
            G2.texSeq++;
            const id = G2.texSeq;
            const src = str(a[0]);
            if (typeof Image !== 'undefined' && src) {
                const img = new Image();
                img.onload = () => { G2.textures.set(id, img); };
                img.src = src;
            }
            return id;
        }
        case 'texture_solid': {
            G2.texSeq++;
            const id = G2.texSeq;
            if (typeof document !== 'undefined') {
                const c = document.createElement('canvas');
                c.width = Math.max(1, int(a[0], 16)); c.height = Math.max(1, int(a[1], 16));
                const cx = c.getContext('2d');
                if (cx) {
                    cx.fillStyle = parseColor(a.length > 4 ? a[4] : a[2], '#ffffff');
                    cx.fillRect(0, 0, c.width, c.height);
                }
                G2.textures.set(id, c);
            }
            return id;
        }
        case 'texture_bytes': case 'texture_size': case 'texture_free': return 0;
        default: return err(`cogl 里没有这个函数：${f}`);
    }
};

type CmoItem =
    | {kind: 'title'; text: string; dur: number}
    | {kind: 'text'; text: string}
    | {kind: 'rect'; x: number; y: number; w: number; h: number; color: string}
    | {kind: 'line'; x1: number; y1: number; x2: number; y2: number; color: string}
    | {kind: 'circle'; x: number; y: number; r: number; color: string}
    | {kind: 'bg'; color: string}
    | {kind: 'image'; src: string};
interface CmoScene {
    name: string;
    bg: string;
    items: CmoItem[];
}
const CMO: {
    scenes: CmoScene[]; cur: number; images: Map<string, HTMLImageElement>;
    cursor: [number, number]; elements: string[]; stage: {w: number; h: number};
} = {
    scenes: [], cur: -1, images: new Map(), cursor: [0, 0], elements: [], stage: {w: 960, h: 540}
};

const cmoScene = (): CmoScene => {
    if (CMO.cur < 0 || !CMO.scenes[CMO.cur]) {
        CMO.scenes.push({name: 'scene1', bg: '#0f172a', items: []});
        CMO.cur = CMO.scenes.length - 1;
    }
    return CMO.scenes[CMO.cur];
};

const cmoDuration = (sc?: CmoScene): number => {
    const list = sc ? sc.items : CMO.scenes.flatMap(s => s.items);
    let total = 0;
    for (const it of list) {
        if (it.kind === 'title') total += Math.max(0.2, it.dur);
    }
    return Math.max(1, total || Math.max(1, list.length * 0.8));
};

const cmoDraw = (which: number): void => {
    const idx = which >= 0 && which < CMO.scenes.length ? which : Math.max(0, CMO.cur);
    const sc = CMO.scenes[idx];
    if (!sc) return;
    const w = 960, h = 540;
    const s = ensureSurface('2d', w, h, 'CMO 影音');
    const ctx = s.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = sc.bg;
    ctx.fillRect(0, 0, w, h);
    let bodyY = 190;
    for (const it of sc.items) {
        if (it.kind === 'bg') {
            ctx.fillStyle = it.color;
            ctx.fillRect(0, 0, w, h);
        } else if (it.kind === 'rect') {
            ctx.fillStyle = it.color;
            ctx.fillRect(it.x, it.y, it.w, it.h);
        } else if (it.kind === 'line') {
            ctx.strokeStyle = it.color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(it.x1, it.y1);
            ctx.lineTo(it.x2, it.y2);
            ctx.stroke();
        } else if (it.kind === 'circle') {
            ctx.fillStyle = it.color;
            ctx.beginPath();
            ctx.arc(it.x, it.y, Math.max(0, it.r), 0, Math.PI * 2);
            ctx.fill();
        } else if (it.kind === 'title') {
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 54px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(it.text, w / 2, 120);
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(w / 2 - 48, 164, 96, 5);
            bodyY = Math.max(bodyY, 220);
        } else if (it.kind === 'text') {
            ctx.fillStyle = '#cbd5e1';
            ctx.font = '24px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            const lines: string[] = [];
            let line = '';
            for (const ch of it.text) {
                if (line.length >= 30) { lines.push(line); line = ''; }
                line += ch;
            }
            if (line || !lines.length) lines.push(line);
            for (const ln of lines) {
                ctx.fillText(ln, 80, bodyY);
                bodyY += 38;
            }
        } else if (it.kind === 'image') {
            const img = CMO.images.get(it.src);
            if (img && img.complete && img.naturalWidth > 0) {
                const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight, 1);
                const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
                ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
            } else if (!CMO.images.has(it.src) && typeof Image !== 'undefined') {
                const im = new Image();
                im.onload = () => { CMO.images.set(it.src, im); if (surface?.mode === '2d') cmoDraw(idx); };
                im.src = it.src;
                CMO.images.set(it.src, im);
            }
        }
    }
    ctx.restore();
};

const cmoLib = (f: string, a: Args): unknown => {
    switch (f) {
        case 'scene': {
            const name = str(a[0]) || `scene${CMO.scenes.length + 1}`;
            CMO.scenes.push({name, bg: '#0f172a', items: []});
            CMO.cur = CMO.scenes.length - 1;
            return null;
        }
        case 'bg': {
            const color = parseColor(a[0], '#0f172a');
            const sc = cmoScene();
            sc.bg = color;
            sc.items = sc.items.filter(it => it.kind !== 'bg');
            sc.items.unshift({kind: 'bg', color});
            return null;
        }
        case 'title': {
            cmoScene().items.push({kind: 'title', text: str(a[0]), dur: num(a[1], 2)});
            return null;
        }
        case 'subtitle': case 'note': case 'bullet': case 'typewriter': {
            cmoScene().items.push({kind: 'text', text: str(a[0])});
            return null;
        }
        case 'text': {
            cmoScene().items.push({kind: 'text', text: str(a[0])});
            return null;
        }
        case 'rect': {
            cmoScene().items.push({kind: 'rect', x: num(a[0]), y: num(a[1]), w: num(a[2], 100), h: num(a[3], 60), color: parseColor(a[4], '#38bdf8')});
            return null;
        }
        case 'line': {
            cmoScene().items.push({kind: 'line', x1: num(a[0]), y1: num(a[1]), x2: num(a[2], 100), y2: num(a[3], 100), color: parseColor(a[4], '#ffffff')});
            return null;
        }
        case 'circle': case 'dot': case 'ring': case 'glow': {
            cmoScene().items.push({kind: 'circle', x: num(a[0], 100), y: num(a[1], 100), r: num(a[2], 30), color: parseColor(a[3], '#f472b6')});
            return null;
        }
        case 'image': case 'img': case 'pic': {
            cmoScene().items.push({kind: 'image', src: str(a[0])});
            return null;
        }
        case 'duration': return cmoDuration();
        case 'frames': return Math.round(cmoDuration() * 60);
        case 'render': case 'export': case 'preview': case 'play': case 'draw': {
            cmoDraw(int(a[0], 0));
            return null;
        }
        case 'typed': return CMO.scenes.length > 0;
        case 'cursor': CMO.cursor = [num(a[0], 0), num(a[1], 0)]; return null;
        case 'cursor_y': return CMO.cursor[1];
        case 'stage': CMO.stage = {w: Math.max(1, int(a[0], 960)), h: Math.max(1, int(a[1], 540))}; return null;
        case 'camera': case 'cube3': case 'cube': case 'chart': case 'music': case 'audio': case 'beat':
        case 'image_fit': case 'img_fit': case 'image_contain': case 'img_cover': return null;
        case 'image_size': case 'img_size': return [16, 16];
        case 'image_ratio': case 'img_ratio': return 1;
        case 'el': case 'h': case 'elem': {
            const tag = str(a[0] ?? 'div');
            CMO.elements.push(tag);
            return CMO.elements.length;
        }
        case 'mount': return null;
        case 'tree': return [...CMO.elements];
        default: return 0;
    }
};

/* ---------- COGame 综合：2D + 3D 快捷入口共用一套宿主调度 ---------- */
const coGameLib = (f: string, a: Args): unknown => {
    switch (f) {
        case 'open': case 'window': return game2Lib('open', a);
        case 'flip': return game2Lib('end', a);
        case 'close': case 'close_all': closeGame(); return null;
        case 'running': return Boolean(surface?.running);
        case 'clear': return surface?.mode === '3d' ? game3Lib('clear', a) : game2Lib('clear', a);
        case 'width': return surface?.w ?? 0;
        case 'height': return surface?.h ?? 0;
        case 'dt': case 'delta': return 1 / Math.max(1, surface?.fps || 60);
        case 'time': return performance.now() / 1000;
        case 'fps': return surface?.fps ?? 0;
        case 'mx': case 'mouse_x': return Math.round(mouseState.x);
        case 'my': case 'mouse_y': return Math.round(mouseState.y);
        case 'mouse_click': return game2Lib('click', a);
        case 'hit': return game2Lib('pressed', a);
        case 'hit_box': case 'aabb': return game2Lib('aabb', a);
        case 'pixel':
            return game2Lib('rect', [num(a[0]), num(a[1]), 1, 1, a[2] ?? '#ffffff']);
        case 'alpha_rect': {
            need(a, 4, 'cogame.alpha_rect');
            if (!surface) return null;
            surface.ctx.save();
            surface.ctx.globalAlpha = Math.max(0, Math.min(1, num(a[4], 0.5)));
            surface.ctx.fillStyle = parseColor(a[5], '#ffffff');
            surface.ctx.fillRect(num(a[0]), num(a[1]), num(a[2]), num(a[3]));
            surface.ctx.restore();
            return null;
        }
        case 'alpha_circle': {
            need(a, 3, 'cogame.alpha_circle');
            if (!surface) return null;
            surface.ctx.save();
            surface.ctx.globalAlpha = Math.max(0, Math.min(1, num(a[3], 0.5)));
            surface.ctx.fillStyle = parseColor(a[4], '#ffffff');
            surface.ctx.beginPath();
            surface.ctx.arc(num(a[0]), num(a[1]), Math.max(0, num(a[2])), 0, Math.PI * 2);
            surface.ctx.fill();
            surface.ctx.restore();
            return null;
        }
        case 'glow': {
            need(a, 3, 'cogame.glow');
            if (!surface) return null;
            surface.ctx.save();
            surface.ctx.shadowColor = parseColor(a[3], '#38bdf8');
            surface.ctx.shadowBlur = Math.max(1, num(a[2]) * 1.4);
            surface.ctx.fillStyle = parseColor(a[3], '#38bdf8');
            surface.ctx.beginPath();
            surface.ctx.arc(num(a[0]), num(a[1]), Math.max(0.5, num(a[2]) * 0.35), 0, Math.PI * 2);
            surface.ctx.fill();
            surface.ctx.restore();
            return null;
        }
        case 'vgrad': {
            need(a, 4, 'cogame.vgrad');
            if (!surface) return null;
            const x = num(a[0]), y = num(a[1]), w = Math.max(1, num(a[2])), h = Math.max(1, num(a[3]));
            const g = surface.ctx.createLinearGradient(0, y, 0, y + h);
            g.addColorStop(0, parseColor(a[4], '#38bdf8'));
            g.addColorStop(1, parseColor(a[5], '#0f172a'));
            surface.ctx.fillStyle = g;
            surface.ctx.fillRect(x, y, w, h);
            return null;
        }
        // 3D 入口
        case 'persp': return game3Lib('fov', a);
        case 'look': case 'lookat': return game3Lib('look', a);
        case 'up':
            if (a.length >= 3) G3.up = vnorm({x: num(a[0], 0), y: num(a[1], 1), z: num(a[2], 0)});
            return null;
        case 'light': return game3Lib('light', a);
        case 'ambient': G3.ambient = Math.max(0, Math.min(1, num(a[0], 0.45))); return null;
        case 'fog': case 'cull': return null;
        case 'push': G3.stack.push({cam: {...G3.cam}, target: {...G3.target}, fov: G3.fov}); return null;
        case 'pop': {
            const st = G3.stack.pop();
            if (st) { G3.cam = st.cam; G3.target = st.target; G3.fov = st.fov; }
            return null;
        }
        case 'reset': case 'reset3d':
            G3.tris = [];
            G3.cam = {x: 0, y: 1.2, z: -5};
            G3.target = {x: 0, y: 0, z: 0};
            G3.fov = 60;
            G3.up = {x: 0, y: 1, z: 0};
            G3.grid = false;
            G3.stack = [];
            return null;
        case 'translate': case 'move': case 'rotate': case 'scale': return null;
        case 'clear3': return game3Lib('clear', a);
        case 'box': case 'cuboid': case 'cube': return game3Lib('cube', a);
        case 'plane': return game3Lib('plane', a);
        case 'floor': return game3Lib('plane', [0, 0, 0, num(a[0], 20), num(a[0], 20), a[1] ?? '#334155']);
        case 'grid': return game3Lib('grid', a);
        case 'sphere': case 'ball': return game3Lib('sphere', a);
        case 'tri3': case 'triangle3': return game3Lib('tri', a);
        case 'line3': return game2Lib('line', [num(a[0]), num(a[1]), num(a[3]), num(a[4]), a[6] ?? '#ffffff', 1]);
        case 'text3': return game3Lib('text', a);
        case 'project': {
            if (!surface) return [0, 0];
            const p = project({x: num(a[0]), y: num(a[1]), z: num(a[2])}, surface);
            return p ? [Math.round(p.x), Math.round(p.y)] : [0, 0];
        }
        case 'snapshot': return surface ? surface.canvas.toDataURL('image/png') : '';
        case 'camera': return a.length >= 6 ? game3Lib('camera', a) : game2Lib('camera', a);
        default: return game2Lib(f, a);
    }
};

const route = (full: string, a: Args): unknown => {
    const dot = full.indexOf('.');
    if (dot < 0) return err(`标准库函数名不对：${full}`);
    const ns = full.slice(0, dot), f = full.slice(dot + 1);
    switch (ns) {
        case 'time': return timeLib(f, a);
        case 'random': return randomLib(f, a);
        case 'os': return osLib(f, a);
        case 're': return reLib(f, a);
        case 'ui': return uiLib(f, a);
        case 'net': return netLib(f, a);
        case 'cogame2': return game2Lib(f, a);
        case 'cogame3': return game3Lib(f, a);
        case 'cogame': return coGameLib(f, a);
        case 'cogl': return coglLib(f, a);
        case 'cmo': return cmoLib(f, a);
        default: return err(`没有这个库：${ns}`);
    }
};

/** 处理 `__std__<库>.<函数>`；返回 `{__error}` 时 Rust 侧会转成运行时错误。 */
export function handleStdlibCall(name: string, args: Args): unknown {
    const key = name.startsWith('__std__') ? name.slice(7) : name;
    try {
        return route(key, args ?? []);
    } catch (e) {
        return { __error: e instanceof Error ? e.message : String(e) };
    }
}

/** 停止游戏画面（停止全部脚本/切换作品时调用） */
export function stopCopperGames(): void {
    closeGame();
}