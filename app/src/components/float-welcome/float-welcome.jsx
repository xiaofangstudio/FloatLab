import PropTypes from 'prop-types';
import React from 'react';

/**
 * FloatLab 启动页。
 *
 * 这不是 Scratch 的作品页，也不是浏览器标签页：它是一整块壁纸上的玻璃工作台。
 * 左边是品牌与入口，右边直接摆一块真实舞台和几枚积木，让人一眼知道这是
 * “Copper 的桌面积木编辑器”，而不是某个网页换皮。
 */

const C = {
    ink: '#0B2233',
    sub: '#3F6178',
    faint: '#6F8DA2',
    cyan: '#00B8E6',
    cyanDeep: '#008FC4',
    blue: '#2F7BFF',
    coral: '#FF8577',
    amber: '#FFC247',
    line: 'rgba(255,255,255,0.58)'
};

const styles = {
    root: {
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        overflow: 'hidden',
        background: `linear-gradient(120deg, rgba(248,253,255,0.30) 0%, rgba(228,247,255,0.12) 46%, rgba(206,239,250,0.22) 100%),
            url("/blocks-media/floatlab/wallpaper.png") center / cover no-repeat`,
        color: C.ink,
        fontFamily: '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    },
    glowA: {
        position: 'absolute',
        width: 620,
        height: 620,
        left: -180,
        top: -220,
        borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(255,255,255,0.66), rgba(255,255,255,0) 68%)',
        pointerEvents: 'none'
    },
    glowB: {
        position: 'absolute',
        width: 760,
        height: 760,
        right: -260,
        bottom: -360,
        borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(0,208,248,0.20), rgba(0,208,248,0) 66%)',
        pointerEvents: 'none'
    },
    header: {
        position: 'relative',
        height: 78,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '0 32px',
        boxSizing: 'border-box'
    },
    brandMark: {
        width: 40,
        height: 40,
        borderRadius: 13,
        overflow: 'hidden',
        background: '#00D0F8',
        boxShadow: '0 8px 18px -8px rgba(0,144,188,0.8), inset 0 0 0 1px rgba(255,255,255,0.45)'
    },
    brandText: {
        display: 'flex',
        flexDirection: 'column',
        gap: 2
    },
    brandName: {
        fontSize: 23,
        lineHeight: 1.1,
        fontWeight: 800,
        letterSpacing: '-0.02em'
    },
    brandSub: {
        fontSize: 10,
        letterSpacing: '0.16em',
        color: C.sub,
        fontWeight: 600
    },
    headerSpacer: {flex: 1},
    copperPill: {
        height: 30,
        padding: '0 12px',
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        borderRadius: 10,
        background: 'rgba(255,255,255,0.38)',
        border: `1px solid ${C.line}`,
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        fontSize: 11,
        fontWeight: 700,
        color: C.sub
    },
    copperDot: {
        width: 7,
        height: 7,
        borderRadius: '50%',
        background: C.cyan,
        boxShadow: `0 0 0 3px rgba(0,184,230,0.16)`
    },
    iconButton: {
        width: 34,
        height: 34,
        borderRadius: 11,
        border: `1px solid ${C.line}`,
        background: 'rgba(255,255,255,0.30)',
        color: C.sub,
        display: 'grid',
        placeItems: 'center',
        fontSize: 14,
        cursor: 'pointer',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)'
    },
    main: {
        position: 'relative',
        height: 'calc(100% - 78px - 46px)',
        display: 'grid',
        placeItems: 'center',
        padding: '0 46px',
        boxSizing: 'border-box'
    },
    panel: {
        width: 'min(1160px, 100%)',
        minHeight: 560,
        maxHeight: '100%',
        borderRadius: 36,
        padding: '42px 46px 34px',
        boxSizing: 'border-box',
        display: 'flex',
        gap: 46,
        alignItems: 'center',
        background: 'linear-gradient(145deg, rgba(255,255,255,0.46), rgba(238,249,255,0.24))',
        border: '1px solid rgba(255,255,255,0.72)',
        boxShadow: '0 42px 110px -48px rgba(7, 46, 74, 0.55), inset 0 1px 0 rgba(255,255,255,0.86)',
        backdropFilter: 'blur(34px) saturate(145%)',
        WebkitBackdropFilter: 'blur(34px) saturate(145%)',
        overflow: 'hidden'
    },
    copy: {
        flex: '0 0 47%',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start'
    },
    kicker: {
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        height: 26,
        padding: '0 11px',
        borderRadius: 999,
        background: 'rgba(0,184,230,0.10)',
        border: '1px solid rgba(0,184,230,0.22)',
        color: C.cyanDeep,
        fontSize: 10,
        fontWeight: 800,
        letterSpacing: '0.14em'
    },
    h1: {
        margin: '24px 0 0',
        fontSize: 48,
        lineHeight: 1.16,
        fontWeight: 800,
        letterSpacing: '-0.035em',
        maxWidth: 470
    },
    lead: {
        margin: '18px 0 0',
        maxWidth: 430,
        fontSize: 14,
        lineHeight: 1.9,
        color: C.sub
    },
    actions: {
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        marginTop: 30
    },
    primary: {
        height: 54,
        padding: '0 28px',
        border: 0,
        borderRadius: 17,
        background: 'linear-gradient(180deg, #17D0F2, #00B4E2)',
        color: '#04222E',
        fontSize: 15,
        fontWeight: 800,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        boxShadow: '0 18px 34px -18px rgba(0,168,216,0.9), inset 0 1px 0 rgba(255,255,255,0.55)'
    },
    open: {
        height: 54,
        padding: '0 20px',
        borderRadius: 17,
        border: `1px solid ${C.line}`,
        background: 'rgba(255,255,255,0.30)',
        color: C.sub,
        fontSize: 12,
        fontWeight: 700,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)'
    },
    templates: {
        marginTop: 34,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        width: '100%',
        maxWidth: 440
    },
    templatesLabel: {
        fontSize: 10,
        letterSpacing: '0.14em',
        color: C.faint,
        fontWeight: 700,
        marginBottom: 2
    },
    templateChip: {
        height: 44,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '0 14px',
        borderRadius: 13,
        border: '1px solid rgba(255,255,255,0.52)',
        background: 'rgba(255,255,255,0.24)',
        color: C.ink,
        cursor: 'pointer',
        textAlign: 'left',
        width: '100%'
    },
    ratio: {
        width: 40,
        fontSize: 11,
        fontWeight: 800,
        color: C.cyanDeep,
        letterSpacing: '0.02em'
    },
    templateName: {fontSize: 12, fontWeight: 700},
    templateMeta: {flex: 1, fontSize: 10, color: C.faint, textAlign: 'right'},
    note: {
        marginTop: 26,
        fontSize: 10,
        lineHeight: 1.8,
        color: C.faint
    },
    previewArea: {
        flex: '1 1 auto',
        minWidth: 0,
        alignSelf: 'stretch',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        position: 'relative'
    },
    stage: {
        position: 'relative',
        width: '100%',
        aspectRatio: '4 / 3',
        maxHeight: 430,
        borderRadius: 28,
        overflow: 'hidden',
        border: '1px solid rgba(255,255,255,0.72)',
        boxShadow: '0 30px 60px -34px rgba(12,64,96,0.70), inset 0 0 0 1px rgba(255,255,255,0.38)'
    },
    stageImage: {
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: 'cover'
    },
    stageTint: {
        position: 'absolute',
        inset: 0,
        background: 'linear-gradient(180deg, rgba(255,255,255,0.10), rgba(0,64,96,0.06))'
    },
    stageBadge: {
        position: 'absolute',
        left: 16,
        top: 16,
        height: 26,
        padding: '0 10px',
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        borderRadius: 9,
        background: 'rgba(9,42,62,0.26)',
        border: '1px solid rgba(255,255,255,0.28)',
        color: 'rgba(255,255,255,0.92)',
        fontSize: 9,
        fontWeight: 700,
        letterSpacing: '0.08em',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)'
    },
    mascot: {
        position: 'absolute',
        left: '50%',
        top: '52%',
        width: 154,
        height: 154,
        transform: 'translate(-50%, -50%)',
        filter: 'drop-shadow(0 24px 28px rgba(0, 88, 120, 0.30))'
    },
    shadow: {
        position: 'absolute',
        left: '50%',
        top: '70%',
        width: 190,
        height: 30,
        transform: 'translateX(-50%)',
        borderRadius: '50%',
        background: 'radial-gradient(ellipse, rgba(0,56,82,0.20), rgba(0,56,82,0) 70%)'
    },
    startPill: {
        position: 'absolute',
        left: '50%',
        bottom: 26,
        transform: 'translateX(-50%)',
        height: 46,
        padding: '0 20px 0 8px',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        borderRadius: 999,
        background: '#337CFF',
        color: '#fff',
        fontSize: 13,
        fontWeight: 700,
        boxShadow: '0 16px 30px -14px rgba(25,76,196,0.8), inset 0 1px 0 rgba(255,255,255,0.28)',
        whiteSpace: 'nowrap'
    },
    startCircle: {
        width: 32,
        height: 32,
        borderRadius: '50%',
        background: 'rgba(255,255,255,0.92)',
        display: 'grid',
        placeItems: 'center',
        color: '#337CFF',
        fontSize: 14,
        fontWeight: 900
    },
    floatBlock: {
        position: 'absolute',
        height: 44,
        padding: '0 14px',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        borderRadius: 16,
        color: '#fff',
        fontSize: 11,
        fontWeight: 700,
        boxShadow: '0 16px 30px -18px rgba(22,56,84,0.72)',
        whiteSpace: 'nowrap',
        border: '1px solid rgba(255,255,255,0.38)'
    },
    floatField: {
        height: 26,
        minWidth: 32,
        padding: '0 8px',
        borderRadius: 999,
        background: 'rgba(255,255,255,0.94)',
        color: '#294255',
        fontSize: 10,
        fontWeight: 800,
        display: 'grid',
        placeItems: 'center'
    },
    previewFooter: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 14,
        padding: '0 4px'
    },
    speedChip: {
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        fontSize: 10,
        color: C.sub,
        fontWeight: 700
    },
    speedDot: {
        width: 6,
        height: 6,
        borderRadius: '50%',
        background: '#29D3A2',
        boxShadow: '0 0 0 3px rgba(41,211,162,0.18)'
    },
    footer: {
        position: 'relative',
        height: 46,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 34px',
        fontSize: 10,
        color: C.faint,
        letterSpacing: '0.04em'
    }
};

const templates = [
    {key: '4:3', ratio: '4:3', name: '空白作品', meta: '标准舞台 · 从零开始'},
    {key: '16:9', ratio: '16:9', name: '横屏演示', meta: '演示 / 动画'},
    {key: '9:16', ratio: '9:16', name: '竖屏互动', meta: '手机 / 短视频'}
];

const Mascot = () => (
    <img
        alt="小方"
        draggable={false}
        src="/blocks-media/floatlab/xiaofang.png"
        style={styles.mascot}
    />
);

class FloatWelcome extends React.Component {
    handleStart (template = '4:3') {
        this.props.onStart({template});
    }

    render () {
        return (
            <div style={styles.root} role="dialog" aria-label="FloatLab 启动页">
                <div style={styles.glowA} />
                <div style={styles.glowB} />

                <header style={styles.header}>
                    <span style={styles.brandMark}>
                        <img
                            alt=""
                            draggable={false}
                            src="/blocks-media/floatlab/xiaofang.png"
                            style={{width: '100%', height: '100%', display: 'block', objectFit: 'contain'}}
                        />
                    </span>
                    <div style={styles.brandText}>
                        <span style={styles.brandName}>FloatLab</span>
                        <span style={styles.brandSub}>小方工作室 · COPPER 工作台</span>
                    </div>
                    <div style={styles.headerSpacer} />
                    <div style={styles.copperPill}>
                        <span style={styles.copperDot} />
                        Copper 2.3
                    </div>
                    <button type="button" style={styles.iconButton} title="设置" aria-label="设置">⚙</button>
                    <button type="button" style={styles.iconButton} title="帮助" aria-label="帮助">?</button>
                </header>

                <main style={styles.main}>
                    <section style={styles.panel}>
                        <div style={styles.copy}>
                            <div style={styles.kicker}>
                                <span style={{width: 5, height: 5, borderRadius: '50%', background: C.cyan}} />
                                RUST 内核 · 桌面级编译
                            </div>
                            <h1 style={styles.h1}>把想法，<br />拼成会动的作品。</h1>
                            <p style={styles.lead}>
                                FloatLab 是 Copper 语言的桌面积木工作台。拖一块，吸一块，
                                按下开始就能跑；底层 Rust 内核，比 CJS 更快。
                            </p>

                            <div style={styles.actions}>
                                <button
                                    type="button"
                                    style={styles.primary}
                                    onClick={() => this.handleStart('4:3')}
                                >
                                    <span style={{fontSize: 19, lineHeight: 1}}>＋</span>
                                    新建作品
                                </button>
                                <button
                                    type="button"
                                    style={styles.open}
                                    onClick={() => this.handleStart('4:3')}
                                >
                                    <span style={{fontSize: 13}}>⌁</span>
                                    直接打开编辑器
                                </button>
                            </div>

                            <div style={styles.templates}>
                                <span style={styles.templatesLabel}>或者选一个舞台比例</span>
                                {templates.map(t => (
                                    <button
                                        key={t.key}
                                        type="button"
                                        style={styles.templateChip}
                                        onClick={() => this.handleStart(t.key)}
                                    >
                                        <span style={styles.ratio}>{t.ratio}</span>
                                        <span style={styles.templateName}>{t.name}</span>
                                        <span style={styles.templateMeta}>{t.meta}</span>
                                        <span style={{fontSize: 14, color: C.faint}}>›</span>
                                    </button>
                                ))}
                            </div>

                            <div style={styles.note}>
                                作品保存在本机，不会自动上传。<br />
                                导出 `.sb3` 后可以随时再打开。
                            </div>
                        </div>

                        <div style={styles.previewArea}>
                            <div style={styles.stage}>
                                <img
                                    alt=""
                                    draggable={false}
                                    src="/blocks-media/floatlab/wallpaper-stage.png"
                                    style={styles.stageImage}
                                />
                                <div style={styles.stageTint} />
                                <div style={styles.stageBadge}>● 4:3 舞台</div>
                                <div style={styles.shadow} />
                                <Mascot />
                                <div style={styles.startPill}>
                                    <span style={styles.startCircle}>▶</span>
                                    当开始被点击
                                </div>
                            </div>

                            <div style={{
                                ...styles.floatBlock,
                                left: -14,
                                top: 26,
                                background: C.coral,
                                transform: 'rotate(-7deg)'
                            }}>
                                移动
                                <span style={styles.floatField}>10</span>
                                步
                            </div>
                            <div style={{
                                ...styles.floatBlock,
                                right: -10,
                                top: 54,
                                background: C.amber,
                                transform: 'rotate(5deg)',
                                color: '#4A2B00'
                            }}>
                                重复
                                <span style={styles.floatField}>10</span>
                                次
                            </div>

                            <div style={styles.previewFooter}>
                                <span style={styles.speedChip}>
                                    <span style={styles.speedDot} />
                                    Copper 运行时已连接
                                </span>
                                <span style={{fontSize: 9, color: C.faint, letterSpacing: '0.1em'}}>
                                    拖动 · 吸附 · 运行
                                </span>
                            </div>
                        </div>
                    </section>
                </main>

                <footer style={styles.footer}>
                    <span>FloatLab v2.3 · Copper 工作台</span>
                    <span>小方工作室 · 本地模式</span>
                </footer>
            </div>
        );
    }
}

FloatWelcome.propTypes = {
    onStart: PropTypes.func.isRequired
};

export default FloatWelcome;
