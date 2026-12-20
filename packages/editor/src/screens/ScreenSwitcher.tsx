import React, {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {navIcons} from '@/ui/navIcons';
import {useScenes, type SceneSummary} from '@/scenes/useScenes';
import {addScene, deleteScene, loadAndSwitchScene} from '@/scenes/scenes';
import {refreshCurrentThumbnail, useThumbnail} from '@/scenes/thumbnails';
import {engine} from '@/vm/engine';
import {t} from '@/i18n';
import './screens.css';

const DEFAULT_SCENE_NAME = '主场景';

const isAutoSceneName = (name: string): boolean =>
    !name || name === DEFAULT_SCENE_NAME || /^场景\s*\d+$/.test(name);

interface ScreenCardProps {
    scene: SceneSummary;
    index: number;
    canDelete: boolean;
    onPick: (id: string) => void;
    onDelete: (id: string) => void;
}

const ScreenCard: React.FC<ScreenCardProps> = ({scene, index, canDelete, onPick, onDelete}) => {
    const thumb = useThumbnail(scene.id);
    const active = scene.isEditing;
    const role = scene.isEditing
        ? t('正在编辑')
        : scene.isCurrent
            ? t('舞台')
            : '';
    return (
        <div
            className={`screen-card${active ? ' is-active' : ''}${!scene.loaded ? ' is-unloaded' : ''}`}
            role="button"
            tabIndex={0}
            aria-pressed={active}
            onClick={() => onPick(scene.id)}
            onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onPick(scene.id);
                }
            }}
        >
            <div className="screen-thumb">
                {thumb ? <img src={thumb} alt="" draggable={false}/> : (
                    <div className="screen-thumb-empty">{navIcons.scenes}</div>
                )}
                <span className="screen-index">{index + 1}</span>
                {role ? <span className="screen-role">{role}</span> : null}
                {canDelete ? (
                    <button
                        type="button"
                        className="screen-delete"
                        title={t('删除屏幕')}
                        aria-label={t('删除屏幕 {n}', {n: index + 1})}
                        onClick={e => {
                            e.stopPropagation();
                            onDelete(scene.id);
                        }}
                    >×</button>
                ) : null}
            </div>
            <div className="screen-meta">
                <b>{t('第 {n} 屏', {n: index + 1})}</b>
                {!isAutoSceneName(scene.name) ? (
                    <span>{scene.name}</span>
                ) : null}
            </div>
        </div>
    );
};

/**
 * 顶栏的屏幕切换器（编程猫式第几屏）。
 *
 * 底层是作品已有的多场景能力：每一屏有独立的背景和角色；这里只做屏幕编号、
 * 缩略图、切换和新建，没动画、转场和自动播放。
 */
const ScreenSwitcher: React.FC = () => {
    const {scenes, editingId, currentId} = useScenes();
    const [open, setOpen] = useState(false);
    const [wantOpen, setWantOpen] = useState(false);
    const [pos, setPos] = useState<{top: number; right: number}>({top: 52, right: 12});
    const root = useRef<HTMLDivElement>(null);
    const button = useRef<HTMLButtonElement>(null);
    const launchHandled = useRef(false);

    const active = scenes.find(s => s.id === editingId) ?? scenes.find(s => s.id === currentId) ?? scenes[0];
    const activeIndex = active ? scenes.findIndex(s => s.id === active.id) : -1;

    // 屏幕用的切换积木走 gandiScene 扩展；老作品里可能没装，这里保证它一定在。
    useEffect(() => {
        const vm = engine.vm as unknown as {extensionManager?: {loadExtensionURL?: (id: string, builtin?: boolean) => Promise<unknown>}};
        void vm.extensionManager?.loadExtensionURL?.('gandiScene', false)?.catch(() => undefined);
    }, []);

    useEffect(() => {
        const launch = (): void => {
            setWantOpen(true);
            if (scenes.length) {
                setOpen(true);
            }
        };
        const onLaunch = (e: Event): void => {
            if ((e as CustomEvent<string>).detail === 'screens') {
                launch();
            }
        };
        if (!launchHandled.current &&
            (window as unknown as {__floatlabLaunchKind?: string}).__floatlabLaunchKind === 'screens') {
            launchHandled.current = true;
            try {
                delete (window as unknown as {__floatlabLaunchKind?: string}).__floatlabLaunchKind;
            } catch {
                // window 字段删不掉也不影响，ref 已经拦住重复触发。
            }
            launch();
        }
        window.addEventListener('floatlab-launch-kind', onLaunch);
        return () => window.removeEventListener('floatlab-launch-kind', onLaunch);
    }, [scenes.length]);

    useEffect(() => {
        if (wantOpen && scenes.length && !open) {
            setOpen(true);
            setWantOpen(false);
        }
    }, [wantOpen, scenes.length, open]);

    useLayoutEffect(() => {
        if (!open) {
            return;
        }
        const place = (): void => {
            const r = button.current?.getBoundingClientRect();
            if (!r) {
                return;
            }
            setPos({top: Math.round(r.bottom + 8), right: Math.max(12, Math.round(window.innerWidth - r.right))});
        };
        place();
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, [open]);

    useEffect(() => {
        if (!open) {
            return;
        }
        refreshCurrentThumbnail();
        const onDown = (e: PointerEvent): void => {
            if (!root.current?.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent): void => {
            if (e.key === 'Escape') {
                setOpen(false);
            }
        };
        document.addEventListener('pointerdown', onDown, true);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onDown, true);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const pick = useCallback((id: string): void => {
        setOpen(false);
        void loadAndSwitchScene(id);
    }, []);

    const remove = useCallback((id: string): void => {
        void deleteScene(id);
    }, []);

    const create = useCallback((): void => {
        setOpen(false);
        void addScene();
    }, []);

    if (!active) {
        return null;
    }

    return (
        <div className="screen-switch-root" ref={root}>
            <button
                ref={button}
                type="button"
                className={`app-icon-btn screen-switch-btn${open ? ' is-open' : ''}`}
                title={t('屏幕：第 {n} 屏，共 {total} 屏（点击切换）', {n: activeIndex + 1, total: scenes.length})}
                aria-label={t('切换屏幕')}
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen(v => !v)}
            >
                {navIcons.scenes}
                <span>{t('第 {n} 屏', {n: activeIndex + 1})}</span>
            </button>
            {open ? (
                <div className="screen-pop" style={{top: pos.top, right: pos.right}} role="dialog" aria-label={t('屏幕')}>
                    <div className="screen-pop-head">
                        <div className="screen-pop-title">
                            <b>{t('屏幕')}</b>
                            <span>{t('第 {n} 屏 / 共 {total} 屏', {n: activeIndex + 1, total: scenes.length})}</span>
                        </div>
                        <button type="button" className="screen-pop-close" aria-label={t('关闭')} onClick={() => setOpen(false)}>×</button>
                    </div>
                    <div className="screen-grid">
                        {scenes.map((scene, index) => (
                            <ScreenCard
                                key={scene.id}
                                scene={scene}
                                index={index}
                                canDelete={scenes.length > 1}
                                onPick={pick}
                                onDelete={remove}
                            />
                        ))}
                        <button type="button" className="screen-card screen-add" onClick={create}>
                            <span className="screen-add-plus" aria-hidden="true">＋</span>
                            <span>{t('新建屏幕')}</span>
                        </button>
                    </div>
                    <p className="screen-pop-foot">
                        {t('每个屏幕的背景和角色彼此独立，用「切换到屏幕」积木在作品里切换。')}
                    </p>
                </div>
            ) : null}
        </div>
    );
};

export default ScreenSwitcher;