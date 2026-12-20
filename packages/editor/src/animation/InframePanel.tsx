import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {LuExternalLink, LuFrame, LuFolderOpen, LuRefreshCw, LuUpload, LuX} from 'react-icons/lu';
import {capturePoster} from '@/animation/animationPages';
import {t} from '@/i18n';
import './inframe.css';

type Mode = 'url' | 'file' | 'folder' | 'col' | 'crop';

interface Box {x: number; y: number; w: number; h: number}

const tauriInvoke = async <T,>(cmd: string, args: Record<string, unknown>): Promise<T> => {
    const internals = (window as unknown as {
        __TAURI_INTERNALS__?: {invoke?: (command: string, args: Record<string, unknown>) => Promise<T>};
    }).__TAURI_INTERNALS__;
    if (!internals?.invoke) {
        throw new Error(t('当前不在桌面版中'));
    }
    return internals.invoke(cmd, args);
};

const escapeHtml = (value: string): string =>
    value.replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch] || ch));

const isRelativeUrl = (raw: string): boolean =>
    !!raw && !/^(?:[a-z]+:|\/\/|#|data:|blob:|mailto:|javascript:)/i.test(raw.trim());

const resolveRelative = (entry: string, raw: string): string => {
    const clean = raw.split('#')[0].split('?')[0].trim();
    if (!clean) return '';
    if (clean.startsWith('/')) return clean.slice(1);
    const parts = entry.split('/').slice(0, -1);
    for (const seg of clean.split('/')) {
        if (seg === '.' || seg === '') continue;
        if (seg === '..') parts.pop();
        else parts.push(seg);
    }
    return parts.join('/');
};

/** 把本地目录/解包目录的 HTML 相对资源改写成 blob URL。 */
const rewriteHtml = (html: string, entry: string, urls: Map<string, string>): string => {
    try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        doc.querySelectorAll('[src],[href]').forEach(el => {
            for (const attr of ['src', 'href']) {
                const raw = el.getAttribute(attr);
                if (!raw || !isRelativeUrl(raw)) continue;
                const key = resolveRelative(entry, raw);
                const hit = urls.get(key) || urls.get(decodeURIComponent(key));
                if (hit) el.setAttribute(attr, hit);
            }
        });
        return '<!doctype html>' + doc.documentElement.outerHTML;
    } catch {
        return html;
    }
};

const findEntry = (names: string[]): string => {
    const lowers = names.map(name => name.toLowerCase());
    const exact = names.find((_, i) => lowers[i] === 'index.html' || lowers[i].endsWith('/index.html'));
    if (exact) return exact;
    const home = names.find((_, i) => lowers[i] === 'home.html' || lowers[i].endsWith('/home.html'));
    if (home) return home;
    return names.find((_, i) => lowers[i].endsWith('.html') || lowers[i].endsWith('.htm')) || '';
};

const InframePanel: React.FC = () => {
    const [open, setOpen] = useState(false);
    const [mode, setMode] = useState<Mode>('url');
    const [url, setUrl] = useState('https://example.com');
    const [path, setPath] = useState('');
    const [srcdoc, setSrcdoc] = useState('');
    const [status, setStatus] = useState('');
    const [poster, setPoster] = useState('');
    const [crop, setCrop] = useState<Box>({x: 0.1, y: 0.1, w: 0.5, h: 0.5});
    const [cropped, setCropped] = useState('');
    const [cropTick, setCropTick] = useState('');
    const frameRef = useRef<HTMLIFrameElement | null>(null);
    const cropStageRef = useRef<HTMLDivElement | null>(null);
    const blobUrls = useRef<string[]>([]);
    const dragStart = useRef<{x: number; y: number} | null>(null);

    const revokeAll = (): void => {
        for (const link of blobUrls.current) {
            try { URL.revokeObjectURL(link); } catch { /* ignore */ }
        }
        blobUrls.current = [];
    };

    useEffect(() => () => revokeAll(), []);

    const blobUrl = (blob: Blob): string => {
        const link = URL.createObjectURL(blob);
        blobUrls.current.push(link);
        return link;
    };

    const loadUrl = (): void => {
        const clean = url.trim();
        if (!clean) return;
        setSrcdoc('');
        setStatus(t('正在内嵌网址：{url}', {url: clean}));
        setCropTick(`${Date.now()}`);
    };

    const loadHtmlText = (html: string, label: string): void => {
        setSrcdoc(html);
        setStatus(t('已内嵌：{name}', {name: label}));
        setCropTick(`${Date.now()}`);
    };

    const pickHtmlFile = async (file: File | null): Promise<void> => {
        if (!file) return;
        const text = await file.text();
        setPath(file.name);
        loadHtmlText(text, file.name);
    };

    const readLocalPath = async (): Promise<void> => {
        const clean = path.trim();
        if (!clean) {
            setStatus(t('请先填写本地 HTML 文件路径，或直接选择文件'));
            return;
        }
        try {
            const data = await tauriInvoke<{bytes: number[]; name?: string}>('read_project_file', {path: clean});
            const text = new TextDecoder('utf-8').decode(new Uint8Array(data.bytes));
            loadHtmlText(text, data.name || clean.split(/[/\\]/).pop() || clean);
        } catch (error) {
            setStatus(t('读取失败：{err}', {err: String(error)}));
        }
    };

    const pickDirectory = async (files: FileList | null): Promise<void> => {
        if (!files || files.length === 0) return;
        revokeAll();
        const entries = new Map<string, File>();
        for (const file of Array.from(files)) {
            const rel = (file as File & {webkitRelativePath?: string}).webkitRelativePath || file.name;
            entries.set(rel.replace(/\\/g, '/'), file);
        }
        const names = [...entries.keys()];
        const entry = findEntry(names);
        if (!entry) {
            setStatus(t('目录里没有找到 .html 文件'));
            return;
        }
        const urls = new Map<string, string>();
        for (const [name, file] of entries) {
            urls.set(name, blobUrl(new Blob([await file.arrayBuffer()], {type: file.type || 'application/octet-stream'})));
        }
        const html = await entries.get(entry)!.text();
        setPath(entry);
        loadHtmlText(rewriteHtml(html, entry, urls), entry);
    };

    const loadColZip = async (file: File): Promise<void> => {
        try {
            const {default: JSZip} = await import('jszip');
            const zip = await JSZip.loadAsync(await file.arrayBuffer());
            const names = Object.keys(zip.files).filter(name => !zip.files[name].dir);
            const entry = findEntry(names);
            if (entry) {
                // 如果这个 .col / 解包目录里本来就带 HTML 页面，直接按目录方式内嵌。
                revokeAll();
                const urls = new Map<string, string>();
                for (const name of names) {
                    const bytes = await zip.files[name].async('uint8array');
                    urls.set(name, blobUrl(new Blob([bytes as BlobPart])));
                }
                const html = await zip.files[entry].async('string');
                setPath(`${file.name} · ${entry}`);
                loadHtmlText(rewriteHtml(html, entry, urls), `${file.name} · ${entry}`);
                return;
            }
            const projectFile = zip.file('project.json');
            if (!projectFile) {
                setStatus(t('这个压缩包既没有 HTML，也不是有效 .col（缺少 project.json）'));
                return;
            }
            const project = JSON.parse(await projectFile.async('string')) as {
                targets?: Array<{
                    name?: string; isStage?: boolean; currentCostume?: number;
                    costumes?: Array<{name?: string; md5ext?: string; dataFormat?: string}>;
                }>;
            };
            const targets = project.targets || [];
            const stage = targets.find(item => item.isStage);
            const spriteNames = targets.filter(item => !item.isStage).map(item => item.name || t('角色'));
            let backdrop = '';
            const costume = stage?.costumes?.[stage.currentCostume ?? 0] || stage?.costumes?.[0];
            if (costume?.md5ext) {
                const asset = zip.file(costume.md5ext) ||
                    zip.file(names.find(name => name === costume.md5ext || name.endsWith(`/${costume.md5ext}`)) || '');
                if (asset) {
                    const ext = (costume.dataFormat || 'png').toLowerCase();
                    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'svg' ? 'image/svg+xml' : `image/${ext}`;
                    const bytes = await asset.async('uint8array');
                    backdrop = blobUrl(new Blob([bytes as BlobPart], {type: mime}));
                }
            }
            const html = `<!doctype html><html><head><meta charset="utf-8"><style>
                html,body{margin:0;height:100%;font-family:system-ui,'Microsoft YaHei',sans-serif;background:#0b1220;color:#eef5ff}
                .wrap{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;box-sizing:border-box}
                .stage{width:min(100%,560px);aspect-ratio:16/9;border-radius:14px;overflow:hidden;background:#111c2e center/cover no-repeat;box-shadow:0 14px 40px rgba(0,0,0,.45);display:grid;place-items:center;font-weight:700}
                .tag{padding:4px 10px;border-radius:999px;background:rgba(56,189,248,.18);color:#7dd3fc;font-size:12px}
                .name{font-size:20px;font-weight:700}.sprites{font-size:12px;opacity:.78;text-align:center}
            </style></head><body><div class="wrap">
                <span class="tag">COL · Copper 工程</span>
                <div class="stage"${backdrop ? ` style="background-image:url('${backdrop}')"` : ''}>${backdrop ? '' : escapeHtml(file.name)}</div>
                <div class="name">${escapeHtml(file.name.replace(/\.(col|zip)$/i, ''))}</div>
                <div class="sprites">${targets.length} 个对象 · ${spriteNames.length ? escapeHtml(spriteNames.join('、')) : '无角色'}</div>
            </div></body></html>`;
            setPath(file.name);
            loadHtmlText(html, file.name);
        } catch (error) {
            setStatus(t('解析 COL 失败：{err}', {err: String(error)}));
        }
    };

    const pickCol = async (file: File | null): Promise<void> => {
        if (file) await loadColZip(file);
    };

    const refreshCropStage = useCallback((): void => {
        const shot = capturePoster();
        setPoster(shot);
        if (!shot) {
            setStatus(t('舞台还没准备好，请先打开作品'));
        }
    }, []);

    useEffect(() => {
        if (open && mode === 'crop' && !poster) {
            refreshCropStage();
        }
    }, [open, mode, poster, refreshCropStage]);

    // 框选区域变化时，把裁出来的画面做成 iframe 内容。
    useEffect(() => {
        if (mode !== 'crop' || !poster) {
            return undefined;
        }
        let alive = true;
        const image = new Image();
        image.onload = () => {
            if (!alive) return;
            const sx = Math.round(crop.x * image.naturalWidth);
            const sy = Math.round(crop.y * image.naturalHeight);
            const sw = Math.max(2, Math.round(crop.w * image.naturalWidth));
            const sh = Math.max(2, Math.round(crop.h * image.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(2, sw);
            canvas.height = Math.max(2, sh);
            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
            const data = canvas.toDataURL('image/jpeg', 0.86);
            setCropped(data);
            setSrcdoc(`<!doctype html><html><body style="margin:0;height:100vh;background:#0b1220 center/cover no-repeat;background-image:url('${data}')"></body></html>`);
        };
        image.src = poster;
        return () => { alive = false; };
    }, [mode, poster, crop]);

    const cropPos = (event: React.PointerEvent): {x: number; y: number} => {
        const box = cropStageRef.current?.getBoundingClientRect();
        if (!box) return {x: 0, y: 0};
        return {
            x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
            y: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height))
        };
    };

    const onCropDown = (event: React.PointerEvent): void => {
        event.currentTarget.setPointerCapture(event.pointerId);
        const start = cropPos(event);
        dragStart.current = start;
        setCrop({x: start.x, y: start.y, w: 0, h: 0});
    };
    const onCropMove = (event: React.PointerEvent): void => {
        if (!dragStart.current) return;
        const now = cropPos(event);
        const x = Math.min(dragStart.current.x, now.x);
        const y = Math.min(dragStart.current.y, now.y);
        setCrop({
            x, y,
            w: Math.max(0.02, Math.abs(now.x - dragStart.current.x)),
            h: Math.max(0.02, Math.abs(now.y - dragStart.current.y))
        });
    };
    const onCropUp = (event: React.PointerEvent): void => {
        if (dragStart.current && (crop.w < 0.02 || crop.h < 0.02)) {
            setCrop({x: 0.1, y: 0.1, w: 0.5, h: 0.5});
        }
        dragStart.current = null;
        try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* ignore */ }
    };

    const frameKey = `${mode}_${url}_${path}_${cropTick}_${Math.round(crop.x * 100)}_${Math.round(crop.y * 100)}_${Math.round(crop.w * 100)}_${Math.round(crop.h * 100)}`;
    const frameSrc = mode === 'url' ? url.trim() : '';
    const modes: Array<{id: Mode; label: string}> = useMemo(() => [
        {id: 'url', label: t('网址')},
        {id: 'file', label: t('本地文件')},
        {id: 'folder', label: t('本机目录')},
        {id: 'col', label: t('其他 COL')},
        {id: 'crop', label: t('项目内框选')}
    ], []);

    return (
        <>
            <button
                type="button"
                className="app-icon-btn"
                title={t('Inframe 内嵌：网址、本地文件、目录、其他 COL 或项目内框选')}
                aria-label={t('Inframe 内嵌')}
                onClick={() => { setOpen(true); if (mode === 'crop') refreshCropStage(); }}
            >
                <LuFrame size={18} />
            </button>
            {open ? (
                <div className="inframe-backdrop" role="dialog" aria-modal="true" aria-label={t('Inframe 内嵌')}>
                    <div className="inframe-modal">
                        <header className="inframe-head">
                            <div className="inframe-title">
                                <span className="inframe-logo"><LuFrame size={17} /></span>
                                <div>
                                    <strong>{t('Inframe 内嵌')}</strong>
                                    <span>{t('在作品里嵌一个网页、本地页面、另一个 COL，或项目内框选的一块画面')}</span>
                                </div>
                            </div>
                            <button type="button" className="anim-icon-x" onClick={() => setOpen(false)} aria-label={t('关闭')}>
                                <LuX size={18} />
                            </button>
                        </header>

                        <div className="inframe-body">
                            <aside className="inframe-side">
                                <div className="inframe-tabs" role="tablist">
                                    {modes.map(item => (
                                        <button
                                            key={item.id}
                                            type="button"
                                            role="tab"
                                            aria-selected={mode === item.id}
                                            className={mode === item.id ? 'is-on' : ''}
                                            onClick={() => setMode(item.id)}
                                        >{item.label}</button>
                                    ))}
                                </div>

                                {mode === 'url' ? (
                                    <div className="inframe-pane">
                                        <label className="inframe-field">
                                            <span>{t('网页地址')}</span>
                                            <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com" onKeyDown={e => { if (e.key === 'Enter') loadUrl(); }} />
                                        </label>
                                        <button type="button" className="anim-btn is-primary" onClick={loadUrl}>
                                            <LuExternalLink size={15} />{t('载入内嵌')}
                                        </button>
                                        <p className="inframe-hint">{t('有些网站设置了 X-Frame-Options，禁止被别人内嵌时只会显示空白。')}</p>
                                    </div>
                                ) : null}

                                {mode === 'file' ? (
                                    <div className="inframe-pane">
                                        <label className="anim-btn inframe-upload">
                                            <LuUpload size={15} />{t('选择本地 HTML 文件')}
                                            <input type="file" accept=".html,.htm,text/html" hidden onChange={e => { void pickHtmlFile(e.target.files?.[0] || null); }} />
                                        </label>
                                        <label className="inframe-field">
                                            <span>{t('或直接填写本机绝对路径')}</span>
                                            <input value={path} onChange={e => setPath(e.target.value)} placeholder="D:\pages\index.html" onKeyDown={e => { if (e.key === 'Enter') void readLocalPath(); }} />
                                        </label>
                                        <button type="button" className="anim-btn" onClick={() => { void readLocalPath(); }}>
                                            <LuFolderOpen size={15} />{t('从路径读取')}
                                        </button>
                                    </div>
                                ) : null}

                                {mode === 'folder' ? (
                                    <div className="inframe-pane">
                                        <label className="anim-btn is-primary inframe-upload">
                                            <LuFolderOpen size={15} />{t('选择本机目录')}
                                            <input
                                                type="file"
                                                multiple
                                                // @ts-expect-error webkitdirectory 不是标准 React 属性
                                                webkitdirectory=""
                                                hidden
                                                onChange={e => { void pickDirectory(e.target.files); }}
                                            />
                                        </label>
                                        <p className="inframe-hint">{t('会优先找目录里的 index.html / home.html；相对路径的脚本、样式和图片会一起带上。')}</p>
                                        {path ? <code className="inframe-path">{path}</code> : null}
                                    </div>
                                ) : null}

                                {mode === 'col' ? (
                                    <div className="inframe-pane">
                                        <label className="anim-btn is-primary inframe-upload">
                                            <LuUpload size={15} />{t('选择另一个 .col / 解包 ZIP')}
                                            <input type="file" accept=".col,.zip" hidden onChange={e => { void pickCol(e.target.files?.[0] || null); }} />
                                        </label>
                                        <p className="inframe-hint">{t('支持 .col 或改成 .zip 解包后的目录打包；没有 HTML 时会自动生成 Copper 工程预览卡。')}</p>
                                        {path ? <code className="inframe-path">{path}</code> : null}
                                    </div>
                                ) : null}

                                {mode === 'crop' ? (
                                    <div className="inframe-pane">
                                        <button type="button" className="anim-btn is-primary" onClick={refreshCropStage}>
                                            <LuRefreshCw size={15} />{t('刷新为当前舞台')}
                                        </button>
                                        <div className="inframe-hint">{t('在右边截图上拖一个框，就是嵌进作品的区域。')}</div>
                                        <div className="inframe-crop-readout">
                                            x {Math.round(crop.x * 100)}% · y {Math.round(crop.y * 100)}% · 宽 {Math.round(crop.w * 100)}% · 高 {Math.round(crop.h * 100)}%
                                        </div>
                                        {cropped ? <img className="inframe-crop-preview" src={cropped} alt={t('框选预览')} /> : null}
                                    </div>
                                ) : null}
                            </aside>

                            <section className="inframe-main">
                                <div className="inframe-address">
                                    <span className="inframe-dot" />
                                    <span>{mode === 'url' ? (url || t('未填写网址')) : (path || t('尚未选择来源'))}</span>
                                    <button type="button" title={t('刷新预览')} onClick={() => setCropTick(String(Date.now()))}><LuRefreshCw size={14} /></button>
                                </div>
                                {mode === 'crop' ? (
                                    <div
                                        className="inframe-crop-stage"
                                        ref={cropStageRef}
                                        onPointerDown={onCropDown}
                                        onPointerMove={onCropMove}
                                        onPointerUp={onCropUp}
                                        onPointerCancel={onCropUp}
                                        style={poster ? {backgroundImage: `url(${poster})`} : undefined}
                                    >
                                        {poster ? null : <span>{t('点击左侧「刷新为当前舞台」获取画面')}</span>}
                                        {poster ? (
                                            <div
                                                className="inframe-crop-box"
                                                style={{left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%`}}
                                            />
                                        ) : null}
                                    </div>
                                ) : null}
                                <iframe
                                    key={frameKey}
                                    ref={frameRef}
                                    className={`inframe-frame${mode === 'crop' ? ' is-hidden' : ''}`}
                                    title={t('Inframe 内嵌预览')}
                                    src={mode === 'url' ? frameSrc : undefined}
                                    srcDoc={mode === 'url' ? undefined : srcdoc}
                                    sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"
                                    referrerPolicy="no-referrer"
                                />
                                <footer className="inframe-status">{status || t('内嵌沙箱预览：脚本可运行，但拿不到编辑器本身的权限。')}</footer>
                            </section>
                        </div>
                    </div>
                </div>
            ) : null}
        </>
    );
};

export default InframePanel;