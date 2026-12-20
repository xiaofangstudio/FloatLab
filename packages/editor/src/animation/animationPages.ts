/**
 * 编程猫式「第几页 / 共几页」分页动画数据。
 * 存在舞台一个隐藏变量里，随 .col 的 project.json 一起保存，换机器打开页还在。
 */
import {engine} from '@/vm/engine';

export type PageTransition = 'none' | 'fade' | 'slide-left' | 'slide-right' | 'zoom' | 'flip' | 'wipe';

export interface AnimationPage {
    id: string;
    title: string;
    note: string;
    poster: string;
    tint: string;
    transition: PageTransition;
    duration: number;
}

const VAR_ID = '__floatlab_animation_pages';
const VAR_NAME = '__FloatLab动画页';

export const TRANSITIONS: {value: PageTransition; label: string}[] = [
    {value: 'none', label: '直接切换'},
    {value: 'fade', label: '淡入淡出'},
    {value: 'slide-left', label: '向左滑动'},
    {value: 'slide-right', label: '向右滑动'},
    {value: 'zoom', label: '放大推近'},
    {value: 'flip', label: '翻页翻转'},
    {value: 'wipe', label: '擦除揭示'}
];

const TINTS = ['#0ea5e9', '#8b5cf6', '#f97316', '#10b981', '#ec4899', '#eab308', '#6366f1'];

const uid = (): string => `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export const makePage = (index: number): AnimationPage => ({
    id: uid(),
    title: `第 ${index} 页`,
    note: '',
    poster: '',
    tint: TINTS[(index - 1) % TINTS.length],
    transition: index === 1 ? 'none' : 'fade',
    duration: 2000
});

const coerce = (raw: unknown): AnimationPage[] => {
    if (!Array.isArray(raw)) {
        return [];
    }
    const pages: AnimationPage[] = [];
    raw.forEach((item, i) => {
        if (!item || typeof item !== 'object') {
            return;
        }
        const anyItem = item as Partial<AnimationPage>;
        pages.push({
            id: typeof anyItem.id === 'string' && anyItem.id ? anyItem.id : uid(),
            title: typeof anyItem.title === 'string' ? anyItem.title : `第 ${i + 1} 页`,
            note: typeof anyItem.note === 'string' ? anyItem.note : '',
            poster: typeof anyItem.poster === 'string' ? anyItem.poster : '',
            tint: typeof anyItem.tint === 'string' ? anyItem.tint : TINTS[i % TINTS.length],
            transition: (TRANSITIONS.some(t => t.value === anyItem.transition) ? anyItem.transition : 'fade') as PageTransition,
            duration: Math.max(200, Math.min(60000, Number(anyItem.duration) || 2000))
        });
    });
    return pages;
};

export const readAnimationPages = (): AnimationPage[] => {
    try {
        const stage = engine.vm.runtime.getTargetForStage();
        const variable = stage?.variables?.[VAR_ID];
        if (!variable || typeof variable.value !== 'string' || !variable.value) {
            return [];
        }
        return coerce(JSON.parse(variable.value));
    } catch {
        return [];
    }
};

export const writeAnimationPages = (pages: AnimationPage[]): void => {
    try {
        const runtime = engine.vm.runtime as unknown as {
            getTargetForStage?: () => {
                variables?: Record<string, {value: unknown}>;
                createVariable?: (id: string, name: string, type: string) => {value: unknown};
            } | null;
            emitProjectChanged?: () => void;
        };
        const stage = runtime.getTargetForStage?.();
        if (!stage) {
            return;
        }
        let variable = stage.variables?.[VAR_ID];
        if (!variable && stage.createVariable) {
            variable = stage.createVariable(VAR_ID, VAR_NAME, '');
        }
        if (!variable) {
            return;
        }
        variable.value = JSON.stringify(pages);
        try {
            runtime.emitProjectChanged?.();
        } catch {
            /* 忽略事件异常，保存时仍会从变量里序列化 */
        }
    } catch {
        /* 舞台还没准备好时忽略 */
    }
};

export const capturePoster = (): string => {
    try {
        const w = engine.stageWidth || 480;
        const h = engine.stageHeight || 360;
        const scale = 480 / Math.max(w, h);
        return engine.captureStage(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), 'jpeg') || '';
    } catch {
        return '';
    }
};