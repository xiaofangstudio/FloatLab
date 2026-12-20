import React, {useEffect, useRef, useState} from 'react';
import {LuX} from 'react-icons/lu';
import {useDockOptional} from '@/dock/DockContext';
import type {DockLayout} from '@/dock/model';
import {currentFunctionFocus, exitFunctionEditor, onFunctionFocus, type FunctionFocus} from '@/blocks/functionEditor';
import {t} from '@/i18n';
import './function-focus.css';

const FUNCTION_LAYOUT: DockLayout = {
    root: {
        kind: 'split',
        id: 'function-focus-split',
        direction: 'row',
        children: [
            {kind: 'group', id: 'function-focus-toolbox', panels: ['toolbox'], active: 'toolbox'},
            {kind: 'group', id: 'function-focus-blocks', panels: ['blocks'], active: 'blocks'}
        ],
        weights: [0.34, 0.66]
    },
    floating: [],
    hidden: [],
    maximised: null
};

/** 函数专注编辑态的布局切换 + 左上角叉叉。 */
const FunctionFocusHost: React.FC = () => {
    const dock = useDockOptional();
    const [focus, setFocus] = useState<FunctionFocus | null>(() => currentFunctionFocus());
    const saved = useRef<DockLayout | null>(null);
    const wasFocus = useRef(false);

    useEffect(() => onFunctionFocus(setFocus), []);

    useEffect(() => {
        if (!dock) {
            return;
        }
        if (focus && !wasFocus.current) {
            saved.current = dock.layout;
            // 临时换摆法，不写进本地存储：中途退出应用也不会把舞台布局弄丢。
            dock.applyLayout(FUNCTION_LAYOUT as DockLayout, {ephemeral: true});
            wasFocus.current = true;
            return;
        }
        if (!focus && wasFocus.current) {
            wasFocus.current = false;
            if (saved.current) {
                dock.applyLayout(saved.current as DockLayout);
                saved.current = null;
            }
        }
    }, [focus, dock]);

    useEffect(() => {
        if (!focus) {
            return undefined;
        }
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === 'Escape') {
                event.preventDefault();
                exitFunctionEditor();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [focus]);

    if (!focus) {
        return null;
    }
    const kind = focus.returnType === 'boolean' ? t('返回布尔值') :
        focus.returnType === 'none' ? t('命令积木') : t('返回值函数');
    return (
        <>
            <button
                type="button"
                className="fn-focus-x"
                title={t('完成函数编辑（Esc）')}
                aria-label={t('完成函数编辑')}
                onClick={exitFunctionEditor}
            >
                <LuX size={20} />
            </button>
            <div className="fn-focus-badge" aria-live="polite">
                <span className="fn-focus-dot" />
                <span className="fn-focus-title">{focus.title || t('函数')}</span>
                <span className="fn-focus-kind">{kind}</span>
            </div>
        </>
    );
};

export default FunctionFocusHost;