import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
    LuCamera, LuChevronLeft, LuChevronRight, LuCopy, LuFilm, LuPause,
    LuPlay, LuPlus, LuTrash2, LuX
} from 'react-icons/lu';
import {
    capturePoster, makePage, readAnimationPages, TRANSITIONS, writeAnimationPages,
    type AnimationPage, type PageTransition
} from './animationPages';
import {t} from '@/i18n';
import './animation-pages.css';

const TRANSITION_LABEL: Record<PageTransition, string> = {
    none: t('直接切换'),
    fade: t('淡入淡出'),
    'slide-left': t('向左滑动'),
    'slide-right': t('向右滑动'),
    zoom: t('放大推近'),
    flip: t('翻页翻转'),
    wipe: t('擦除揭示')
};

/** 顶栏动画页入口：第几页/共几页、加减页、页间转场与全屏播放。 */
const AnimationPages: React.FC = () => {
    const [open, setOpen] = useState(false);
    const [playing, setPlaying] = useState(false);
    const [pages, setPages] = useState<AnimationPage[]>([]);
    const [current, setCurrent] = useState(0);
    const [playIndex, setPlayIndex] = useState(0);
    const stageRef = useRef<HTMLDivElement | null>(null);

    const load = useCallback((): AnimationPage[] => {
        let next = readAnimationPages();
        if (next.length === 0) {
            next = [makePage(1)];
            writeAnimationPages(next);
        }
        return next;
    }, []);

    // 桌面壳从「新建动画」打开时自动进入动画页面板。
    useEffect(() => {
        const openIfAnimation = (kind?: string): void => {
            if (kind === 'animation') {
                setPages(load());
                setCurrent(0);
                setOpen(true);
            }
        };
        const win = window as unknown as {__floatlabLaunchKind?: string};
        if (win.__floatlabLaunchKind === 'animation') {
            win.__floatlabLaunchKind = undefined;
            openIfAnimation('animation');
        }
        const onLaunchKind = (event: Event): void => {
            openIfAnimation((event as CustomEvent<string>).detail);
        };
        window.addEventListener('floatlab-launch-kind', onLaunchKind);
        return () => window.removeEventListener('floatlab-launch-kind', onLaunchKind);
    }, [load]);

    const openPanel = (): void => {
        const next = load();
        setPages(next);
        setCurrent(curr => Math.min(curr, next.length - 1));
        setOpen(true);
    };

    const commit = (next: AnimationPage[]): void => {
        setPages(next);
        writeAnimationPages(next);
    };

    const active = pages[Math.min(current, Math.max(0, pages.length - 1))] || null;
    const playingPage = pages[Math.min(playIndex, Math.max(0, pages.length - 1))] || null;

    const updateActive = (patch: Partial<AnimationPage>): void => {
        if (!active) {
            return;
        }
        commit(pages.map(page => page.id === active.id ? {...page, ...patch} : page));
    };

    const addPage = (): void => {
        const newPage = makePage(pages.length + 1);
        const at = Math.min(current + 1, pages.length);
        const next = [...pages.slice(0, at), newPage, ...pages.slice(at)];
        commit(next);
        setCurrent(at);
    };

    const duplicatePage = (): void => {
        if (!active) {
            return;
        }
        const copy: AnimationPage = {...active, id: `${active.id}_${Date.now().toString(36)}`, title: `${active.title} 副本`};
        const at = Math.min(current + 1, pages.length);
        commit([...pages.slice(0, at), copy, ...pages.slice(at)]);
        setCurrent(at);
    };

    const deletePage = (): void => {
        if (pages.length <= 1 || !active) {
            return;
        }
        const at = pages.findIndex(page => page.id === active.id);
        const next = pages.filter(page => page.id !== active.id);
        commit(next);
        setCurrent(Math.max(0, Math.min(at, next.length - 1)));
    };

    const movePage = (dir: -1 | 1): void => {
        if (!active) {
            return;
        }
        const at = pages.findIndex(page => page.id === active.id);
        const to = at + dir;
        if (to < 0 || to >= pages.length) {
            return;
        }
        const next = [...pages];
        const [item] = next.splice(at, 1);
        next.splice(to, 0, item);
        commit(next);
        setCurrent(to);
    };

    const capture = (): void => {
        const poster = capturePoster();
        if (poster) {
            updateActive({poster});
        }
    };

    // 播放时的自动翻页（时长按每页自己的设置）。
    useEffect(() => {
        if (!playing || !playingPage || pages.length < 2) {
            return undefined;
        }
        const timer = window.setTimeout(() => {
            setPlayIndex(index => (index + 1) % pages.length);
        }, Math.max(300, playingPage.duration));
        return () => window.clearTimeout(timer);
    }, [playing, playingPage, pages.length]);

    useEffect(() => {
        if (!open && !playing) {
            return undefined;
        }
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === 'Escape') {
                event.preventDefault();
                if (playing) {
                    setPlaying(false);
                } else {
                    setOpen(false);
                }
                return;
            }
            if (event.key === 'ArrowRight') {
                event.preventDefault();
                if (playing && pages.length) {
                    setPlayIndex(index => (index + 1) % pages.length);
                } else if (pages.length) {
                    setCurrent(index => Math.min(pages.length - 1, index + 1));
                }
            } else if (event.key === 'ArrowLeft') {
                event.preventDefault();
                if (playing && pages.length) {
                    setPlayIndex(index => (index - 1 + pages.length) % pages.length);
                } else if (pages.length) {
                    setCurrent(index => Math.max(0, index - 1));
                }
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, playing, pages.length]);

    const posterStyle = useMemo(() => (page: AnimationPage | null): React.CSSProperties => {
        if (!page) {
            return {};
        }
        return page.poster ?
            {backgroundImage: `url(${page.poster})`, backgroundSize: 'cover', backgroundPosition: 'center'} :
            {background: `linear-gradient(135deg, ${page.tint}, ${page.tint}bb 55%, #0f172a)`};
    }, []);

    const startPlay = (): void => {
        if (!pages.length) {
            return;
        }
        setPlayIndex(current);
        setPlaying(true);
    };

    return (
        <>
            <button
                type="button"
                className="app-icon-btn"
                title={t('动画页：第几页 / 共几页、加减页和转场')}
                aria-label={t('动画页')}
                onClick={openPanel}
            >
                <LuFilm size={18} />
            </button>
            {open && !playing ? (
                <div className="anim-pages-backdrop" role="dialog" aria-modal="true" aria-label={t('动画页')}>
                    <div className="anim-pages-modal">
                        <header className="anim-pages-head">
                            <div className="anim-pages-head-left">
                                <span className="anim-pages-logo"><LuFilm size={17} /></span>
                                <div>
                                    <strong>{t('动画页')}</strong>
                                    <span className="anim-pages-counter">
                                        {t('第 {n} 页 / 共 {total} 页', {n: Math.min(current + 1, pages.length), total: pages.length})}
                                    </span>
                                </div>
                            </div>
                            <div className="anim-pages-head-actions">
                                <button type="button" className="anim-btn" onClick={() => setCurrent(c => Math.max(0, c - 1))} disabled={current <= 0} title={t('上一页')}>
                                    <LuChevronLeft size={16} />{t('上一页')}
                                </button>
                                <button type="button" className="anim-btn" onClick={() => setCurrent(c => Math.min(pages.length - 1, c + 1))} disabled={current >= pages.length - 1} title={t('下一页')}>
                                    {t('下一页')}<LuChevronRight size={16} />
                                </button>
                                <button type="button" className="anim-btn is-primary" onClick={startPlay}>
                                    <LuPlay size={15} />{t('播放')}
                                </button>
                                <button type="button" className="anim-icon-x" onClick={() => setOpen(false)} aria-label={t('关闭')}>
                                    <LuX size={18} />
                                </button>
                            </div>
                        </header>

                        <div className="anim-pages-body">
                            <aside className="anim-pages-list" aria-label={t('页面列表')}>
                                {pages.map((page, index) => (
                                    <button
                                        key={page.id}
                                        type="button"
                                        className={`anim-page-thumb${index === current ? ' is-on' : ''}`}
                                        onClick={() => setCurrent(index)}
                                        title={`${t('第 {n} 页', {n: index + 1})} · ${page.title}`}
                                    >
                                        <span className="anim-page-thumb-pic" style={posterStyle(page)}>
                                            {page.poster ? null : <span>{index + 1}</span>}
                                        </span>
                                        <span className="anim-page-thumb-meta">
                                            <b>{t('第 {n} 页', {n: index + 1})}</b>
                                            <em>{TRANSITION_LABEL[page.transition]}</em>
                                        </span>
                                    </button>
                                ))}
                                <button type="button" className="anim-page-add" onClick={addPage}>
                                    <LuPlus size={16} />{t('新建页')}
                                </button>
                            </aside>

                            <section className="anim-pages-main">
                                <div className="anim-page-stage" ref={stageRef} style={posterStyle(active)}>
                                    {active && !active.poster ? (
                                        <div className="anim-page-empty">
                                            <b>{active.title}</b>
                                            <span>{t('舞台还没有记录封面，点下面「记录当前舞台」')}</span>
                                        </div>
                                    ) : null}
                                    <div className="anim-page-badge">{t('第 {n} 页', {n: pages.length ? current + 1 : 0})}</div>
                                </div>

                                {active ? (
                                    <div className="anim-page-form">
                                        <label className="anim-field">
                                            <span>{t('页标题')}</span>
                                            <input
                                                value={active.title}
                                                onChange={e => updateActive({title: e.target.value})}
                                                placeholder={t('比如：开场')}
                                            />
                                        </label>
                                        <label className="anim-field">
                                            <span>{t('进入这页的转场')}</span>
                                            <select
                                                value={active.transition}
                                                onChange={e => updateActive({transition: e.target.value as PageTransition})}
                                            >
                                                {TRANSITIONS.map(item => (
                                                    <option key={item.value} value={item.value}>{item.label}</option>
                                                ))}
                                            </select>
                                        </label>
                                        <label className="anim-field anim-field-duration">
                                            <span>{t('停留时长 (ms)')}</span>
                                            <input
                                                type="number"
                                                min={200}
                                                max={60000}
                                                step={100}
                                                value={active.duration}
                                                onChange={e => updateActive({duration: Math.max(200, Math.min(60000, Number(e.target.value) || 2000))})}
                                            />
                                        </label>
                                        <label className="anim-field anim-field-note">
                                            <span>{t('画面说明 / 台词')}</span>
                                            <textarea
                                                rows={2}
                                                value={active.note}
                                                onChange={e => updateActive({note: e.target.value})}
                                                placeholder={t('这一页要表现什么、角色说什么')}
                                            />
                                        </label>
                                        <div className="anim-page-tools">
                                            <button type="button" className="anim-btn is-primary" onClick={capture}>
                                                <LuCamera size={15} />{t('记录当前舞台')}
                                            </button>
                                            <button type="button" className="anim-btn" onClick={addPage}>
                                                <LuPlus size={15} />{t('加一页')}
                                            </button>
                                            <button type="button" className="anim-btn" onClick={duplicatePage}>
                                                <LuCopy size={15} />{t('复制此页')}
                                            </button>
                                            <button type="button" className="anim-btn" onClick={() => movePage(-1)} disabled={current <= 0} title={t('前移')}>
                                                <LuChevronLeft size={15} />{t('前移')}
                                            </button>
                                            <button type="button" className="anim-btn" onClick={() => movePage(1)} disabled={current >= pages.length - 1} title={t('后移')}>
                                                {t('后移')}<LuChevronRight size={15} />
                                            </button>
                                            <button type="button" className="anim-btn is-danger" onClick={deletePage} disabled={pages.length <= 1}>
                                                <LuTrash2 size={15} />{t('删除此页')}
                                            </button>
                                        </div>
                                    </div>
                                ) : null}
                            </section>
                        </div>
                    </div>
                </div>
            ) : null}

            {playing && playingPage ? (
                <div className="anim-player" role="dialog" aria-modal="true" aria-label={t('动画播放')}>
                    <div
                        key={`${playingPage.id}_${playIndex}`}
                        className={`anim-player-page trans-${playingPage.transition}`}
                        style={{...posterStyle(playingPage), animationDuration: `${playingPage.duration}ms`}}
                    >
                        {playingPage.poster ? null : <strong>{playingPage.title}</strong>}
                        {playingPage.note ? <p>{playingPage.note}</p> : null}
                    </div>
                    <div className="anim-player-bar">
                        <button type="button" onClick={() => setPlayIndex(i => (i - 1 + pages.length) % pages.length)} aria-label={t('上一页')}>
                            <LuChevronLeft size={18} />
                        </button>
                        <span>{t('第 {n} 页 / 共 {total} 页', {n: playIndex + 1, total: pages.length})}</span>
                        <button type="button" onClick={() => setPlayIndex(i => (i + 1) % pages.length)} aria-label={t('下一页')}>
                            <LuChevronRight size={18} />
                        </button>
                        <button type="button" onClick={() => setPlaying(false)} aria-label={t('退出播放')}>
                            <LuPause size={17} />
                        </button>
                        <button type="button" onClick={() => { setPlaying(false); setOpen(true); }} aria-label={t('返回编辑')}>
                            <LuX size={17} />
                        </button>
                    </div>
                </div>
            ) : null}
        </>
    );
};

export default AnimationPages;