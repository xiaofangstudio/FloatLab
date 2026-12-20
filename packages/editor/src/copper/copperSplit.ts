/**
 * 工作区「积木 + Copper 代码」双栏开关。
 *
 * 只存在内存里：开一次顶栏按钮，所有工作区都变成左积木右代码；刷新/重开回到单栏积木。
 */
import {useSyncExternalStore} from 'react';

let split = false;
const listeners = new Set<() => void>();

const emit = (): void => {
    for (const fn of listeners) { fn(); }
};

export const isCopperSplit = (): boolean => split;

export const setCopperSplit = (next: boolean): void => {
    if (split === next) { return; }
    split = next;
    emit();
};

export const toggleCopperSplit = (): void => setCopperSplit(!split);

const subscribe = (fn: () => void): (() => void) => {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
};

export const useCopperSplit = (): boolean => useSyncExternalStore(subscribe, isCopperSplit, isCopperSplit);