/**
 * 专用函数编辑区。
 *
 * 新建（或双击/右键）自制积木后，如果它有自己独立的一页，就进入这个专注态：
 * 隐藏舞台和角色栏，只留左侧积木栏与函数页的积木工作区，左上角一个叉叉退出。
 * 退出时切回进入前的代码页，函数调用块已经在积木栏里可用了。
 */
import {currentFileOf, setCurrentFile} from '@/files/currentFile';
import {rootFileId} from '@/files/codeFiles';

export interface FunctionFocus {
    targetId: string;
    fileId: string;
    proccode: string;
    title: string;
    returnType: string;
}

let focus: FunctionFocus | null = null;
let returnFile: {targetId: string; fileId: string} | null = null;
const listeners = new Set<(value: FunctionFocus | null) => void>();

export const currentFunctionFocus = (): FunctionFocus | null => focus;
export const onFunctionFocus = (fn: (value: FunctionFocus | null) => void): (() => void) => {
    listeners.add(fn);
    return () => {
        listeners.delete(fn);
    };
};
const emit = (): void => {
    for (const fn of listeners) {
        fn(focus);
    }
};

export const enterFunctionEditor = (next: FunctionFocus): void => {
    if (!focus || focus.targetId !== next.targetId) {
        returnFile = {targetId: next.targetId, fileId: currentFileOf(next.targetId)};
    }
    focus = next;
    setCurrentFile(next.targetId, next.fileId);
    emit();
};

export const exitFunctionEditor = (): void => {
    const was = focus;
    focus = null;
    if (was && returnFile && returnFile.targetId === was.targetId) {
        setCurrentFile(was.targetId, returnFile.fileId || rootFileId(was.targetId));
    }
    returnFile = null;
    emit();
};