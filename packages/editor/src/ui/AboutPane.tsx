import React, {useState} from 'react';
import {engine} from '@/vm/engine';
import {t, tm} from '@/i18n';

declare const __BUILD_DATE__: string;

/**
 * 设置里的「关于」页。
 *
 * 顶上是一块深色横幅：FloatLab 字标按深色底设计，放在自己的底上，深浅主题、
 * 自定义主题下都是同一个样子，所以横幅里的颜色全部定死、不读主题变量。
 * 下面的运行环境照常跟主题走。
 */

/** FloatLab 自己的系统能力标签。 */
const SYSTEMS = [tm('Copper 内核'), tm('标准库'), tm('COGame 2D'), tm('COGame 3D'), tm('CMO 影像')];

/** WebGL 版本 + 显卡名。读不到显卡名（扩展被禁、上下文丢了）就只剩版本。 */
const renderInfo = (): string => {
    const gl = engine.vm.runtime.renderer?.gl as WebGLRenderingContext | undefined;
    if (!gl) {
        return '';
    }
    const api = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ?
        'WebGL 2' : 'WebGL 1';
    let gpu = '';
    try {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '');
    } catch {
        // 读不到就不写
    }
    // ANGLE 报的是「ANGLE (厂商, 型号 接口…, 驱动)」，只要型号那一截
    const model = /ANGLE \([^,]+, ([^,(]+)/.exec(gpu)?.[1].trim() ?? gpu;
    return model ? `${api} · ${model}` : api;
};

interface UAData {
    brands?: {brand: string; version: string}[];
    platform?: string;
}

const browserInfo = (): string => {
    const data = (navigator as Navigator & {userAgentData?: UAData}).userAgentData;
    const brand = data?.brands?.find(b => !/not/i.test(b.brand) && b.brand !== 'Chromium') ??
        data?.brands?.find(b => b.brand === 'Chromium');
    if (brand) {
        const name = brand.brand.replace('Google ', '').replace('Microsoft ', '');
        return [`${name} ${brand.version}`, data?.platform].filter(Boolean).join(' · ');
    }
    // Firefox、Safari 没有 userAgentData
    const found = /(Firefox|Version)\/(\d+)/.exec(navigator.userAgent);
    if (!found) {
        return navigator.userAgent;
    }
    return `${found[1] === 'Version' ? 'Safari' : found[1]} ${found[2]}`;
};

const Row: React.FC<{label: string; hint?: string; value: React.ReactNode}> = ({label, hint, value}) => (
    <div className="settings-row">
        <div className="settings-label">
            {label}
            {hint ? <span className="settings-hint">{hint}</span> : null}
        </div>
        <div className="settings-control">
            <span className="settings-text">{value}</span>
        </div>
    </div>
);

const AboutPane: React.FC = () => {
    const [copied, setCopied] = useState(false);
    const stage = `${engine.stageWidth} × ${engine.stageHeight}`;
    const extensions = engine.vm.extensionManager?._loadedExtensions?.size ?? 0;
    const render = renderInfo();
    const browser = browserInfo();

    const copy = (): void => {
        const lines = [
            `FloatLab${__BUILD_DATE__ ? ` (${__BUILD_DATE__})` : ''}`,
            `${t('舞台')}: ${stage}`,
            `${t('已加载的扩展')}: ${extensions}`,
            render ? `${t('渲染')}: ${render}` : '',
            `${t('浏览器')}: ${browser}`
        ].filter(Boolean);
        void navigator.clipboard.writeText(lines.join('\n')).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
        }).catch(() => {
            // 浏览器不给写剪贴板（页面没焦点、权限被拒）时按钮保持原样
        });
    };

    return (
        <>
            <div className="about-banner">
                <div className="about-flmark" aria-hidden="true">FL</div>
                <div className="about-flword" role="img" aria-label="FloatLab">
                    Float<span>Lab</span>
                </div>
                <div className="about-what">{t('小方工作室出品的可视化编程与游戏创作工作室')}</div>
                {__BUILD_DATE__ ? (
                    <div className="about-build">{t('构建于 {date}', {date: __BUILD_DATE__})}</div>
                ) : null}
                <div className="about-systems">
                    {SYSTEMS.map(name => <span key={name} className="about-system">{t(name)}</span>)}
                </div>
            </div>

            <div className="about-makers">
                <p className="about-statement">
                    {t('FloatLab 由小方工作室独立开发。积木脚本由 Copper 编译器编译为原生代码并在 Copper 运行时中执行，底层引擎、标准库与游戏能力均为自研。')}
                </p>
            </div>

            <div className="about-group-head">
                <div className="settings-group">{t('运行环境')}</div>
                <button type="button" className="about-copy" onClick={copy}>
                    {copied ? t('已复制') : t('复制', {_: '剪贴板'})}
                </button>
            </div>
            <Row label={t('舞台')} hint={t('当前的绘制尺寸')} value={stage} />
            <Row label={t('已加载的扩展')} value={extensions} />
            {render ? <Row label={t('渲染')} value={render} /> : null}
            <Row label={t('浏览器')} value={browser} />

            <div className="about-credit">
                {t('运行时基于 Copper 内核、自研标准库与 COGame / COGL / CMO；兼容导入 Scratch 3 作品，文件格式为 FloatLab 原生 .col 工程。')}
            </div>
        </>
    );
};

export default AboutPane;
