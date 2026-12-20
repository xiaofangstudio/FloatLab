import React, {useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {LuCheck, LuCodeXml, LuRefreshCw, LuTriangleAlert, LuWandSparkles} from 'react-icons/lu';
import {loadBlockly} from '@/blocks/loadBlockly';
import {forEachWorkspace} from '@/blocks/dragBridge';
import {claim, blocksOfFile, firstFileId, onCodeFilesChanged} from '@/files/codeFiles';
import {currentFileOf, onCurrentFileChanged} from '@/files/currentFile';
import {loadMonaco} from '@/files/monaco';
import {baseOptions, settingsOptions} from '@/files/editor/options';
import {applyFileTheme, MONACO_THEME} from '@/files/editor/theme';
import {getSettings} from '@/settings';
import {useThemeRevision} from '@/theme';
import {engine, targetById} from '@/vm/engine';
import {STDLIB_SPECS} from '@/blocks/copperStdlib';
import {collectProcedures, collectVariables, parseCopperToXml, projectTarget, type ProcInfo, type VarInfo, type VmBlock} from './copperCode';
import {t} from '@/i18n';
import './copper-code.css';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type Monaco = typeof import('monaco-editor');

const LANG_ID = 'copper';

const COPPER_KEYWORDS = [
    'if', 'elif', 'else', 'while', 'for', 'in', 'to', 'step', 'repeat', 'forever', 'main', 'loop',
    'wait', 'until', 'break', 'balo', 'continue', 'stop', 'all', 'now', 'script', 'return',
    'function', 'fn', 'Function', 'class', 'extends', 'new', 'self', 'this', 'super',
    'and', 'or', 'not', 'int', 'float', 'str', 'bool', 'list', 'dict', 'var',
    'print', 'report', 'debug', 'ask', 'ans', 'import', 'alias', 'time', 'read', 'reset', 'key',
    'del', 'insert', 'replace', 'with', 'at', 'add', 'len', 'range', 'true', 'false', 'null',
    'addr', 'write', 'ptr'
];
const COPPER_TYPES = ['int', 'float', 'str', 'bool', 'list', 'dict', 'ptr', 'addr', 'var'];

let copperRegistered = false;
const ensureCopperLanguage = (monaco: Monaco): void => {
    if (copperRegistered) { return; }
    if (monaco.languages.getLanguages().some(l => l.id === LANG_ID)) {
        copperRegistered = true;
        return;
    }
    copperRegistered = true;
    monaco.languages.register({id: LANG_ID, extensions: ['.co'], aliases: ['Copper', 'Copper 代码']});
    monaco.languages.setMonarchTokensProvider(LANG_ID, {
        ignoreCase: false,
        keywords: COPPER_KEYWORDS,
        types: COPPER_TYPES,
        tokenizer: {
            root: [
                [/\/\*.*$/, 'comment'],
                [/"(?:[^"\\]|\\.)*"/, 'string'],
                [/'(?:[^'\\]|\\.)*'/, 'string'],
                [/\b(?:ans|self|this|super)\b/, 'variable.predefined'],
                [/(function|fn|Function)(\s+)([A-Za-z_\u4e00-\u9fa5]\w*)/, ['keyword', 'white', 'entity.name.function']],
                [/(class)(\s+)([A-Za-z_\u4e00-\u9fa5]\w*)/, ['keyword', 'white', 'entity.name.class']],
                [/\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/, 'number'],
                [/(\.)([A-Za-z_\u4e00-\u9fa5]\w*)/, ['delimiter', 'attribute.name']],
                [/[A-Za-z_\u4e00-\u9fa5]\w*/, {cases: {'@types': 'type', '@keywords': 'keyword', '@default': 'identifier'}}],
                [/[{}()[\]]/, '@brackets'],
                [/[+\-*/%<>=!&|^~?]+/, 'operator'],
                [/[;,.]/, 'delimiter']
            ]
        }
    });
    monaco.languages.setLanguageConfiguration(LANG_ID, {
        comments: {lineComment: '/*'},
        brackets: [['{', '}'], ['(', ')'], ['[', ']']],
        autoClosingPairs: [
            {open: '{', close: '}'}, {open: '(', close: ')'}, {open: '[', close: ']'},
            {open: '"', close: '"'}, {open: "'", close: "'"}
        ],
        surroundingPairs: [
            {open: '{', close: '}'}, {open: '(', close: ')'}, {open: '[', close: ']'},
            {open: '"', close: '"'}, {open: "'", close: "'"}
        ],
        folding: {offSide: true},
        indentationRules: {
            increaseIndentPattern: /^\s*(?:if|elif|else|while|for|repeat|forever|wait until|function|fn|class)\b.*$/,
            decreaseIndentPattern: /^\s*\}/
        }
    });
    monaco.languages.registerCompletionItemProvider(LANG_ID, {
        triggerCharacters: ['.'],
        provideCompletionItems: (model: Any, position: Any) => {
            const word = model.getWordUntilPosition(position);
            const range = {
                startLineNumber: position.lineNumber, startColumn: word.startColumn,
                endLineNumber: position.lineNumber, endColumn: word.endColumn
            };
            const lineBefore = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
            const items: Any[] = [];
            const nsMatch = /([A-Za-z_]\w*)\.[A-Za-z_]*$/.exec(lineBefore);
            if (nsMatch) {
                const ns = nsMatch[1];
                for (const spec of STDLIB_SPECS) {
                    if (spec.ns !== ns) { continue; }
                    items.push({
                        label: spec.fn,
                        kind: monaco.languages.CompletionItemKind.Function,
                        detail: `${spec.ns}.${spec.fn}()`,
                        insertText: `${spec.fn}(${(spec.args ?? []).map((_, i) => `\${${i + 1}:arg${i + 1}}`).join(', ')})`,
                        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
                        range
                    });
                }
            } else if (/\b(motion|looks|sensing|event)\.[A-Za-z_]*$/.test(lineBefore)) {
                const ns = /(motion|looks|sensing|event)\./.exec(lineBefore)![1];
                const calls: Record<string, string[]> = {
                    event: ['when_flag_clicked()', 'when_sprite_clicked()', 'when_stage_clicked()', 'when_key_pressed("space")',
                        'when_broadcast_received("消息")', 'broadcast("消息")', 'broadcast_and_wait("消息")'],
                    motion: ['move_steps(10)', 'turn_right(15)', 'turn_left(15)', 'point_in_direction(90)', 'point_towards("鼠标")',
                        'go_to_xy(0, 0)', 'glide_to_xy(1, 0, 0)', 'set_x(0)', 'change_x_by(10)', 'set_y(0)', 'change_y_by(10)',
                        'if_on_edge_bounce()', 'x_position', 'y_position', 'direction'],
                    looks: ['say("你好")', 'say_for_seconds("你好", 2)', 'think("嗯…")', 'show()', 'hide()',
                        'switch_costume("造型1")', 'next_costume()', 'switch_backdrop("背景1")', 'set_size(100)',
                        'set_effect("COLOR", 25)', 'change_effect_by("COLOR", 25)', 'clear_effects()',
                        'go_to_layer("front")', 'change_layer_by(1, "forward")', 'size', 'costume_info("number")'],
                    sensing: ['key_pressed("space")', 'timer', 'reset_timer()']
                };
                for (const c of calls[ns] ?? []) {
                    const isCall = c.includes('(');
                    items.push({
                        label: c.split('(')[0],
                        kind: monaco.languages.CompletionItemKind.Function,
                        detail: `${ns}.${c}`,
                        insertText: c,
                        range
                    });
                    void isCall;
                }
            } else {
                for (const kw of COPPER_KEYWORDS) {
                    items.push({label: kw, kind: monaco.languages.CompletionItemKind.Keyword, insertText: kw, range});
                }
            }
            return {suggestions: items};
        }
    });
};

/** 只保留当前积木页里能走到的积木，避免把别的页的脚本混进代码里。 */
const pageTarget = (target: Any, pageId: string): Any => {
    const all: Record<string, VmBlock> = target?.blocks?._blocks ?? {};
    if (!pageId) { return target; }
    let roots: string[] = [];
    try {
        roots = blocksOfFile(target.id, pageId);
    } catch {
        roots = Object.values(all).filter(b => b.topLevel && !b.parent).map(b => b.id);
    }
    const keep = new Set<string>();
    const walk = (id: string | null | undefined): void => {
        if (!id || keep.has(id)) { return; }
        const b = all[id];
        if (!b) { return; }
        keep.add(id);
        if (b.next) { walk(b.next); }
        for (const inp of Object.values(b.inputs ?? {})) {
            if (inp?.block) { walk(inp.block); }
            if (inp?.shadow && inp.shadow !== inp.block) { walk(inp.shadow); }
        }
    };
    roots.forEach(walk);
    const filtered: Record<string, VmBlock> = {};
    for (const id of keep) {
        if (all[id]) { filtered[id] = all[id]; }
    }
    return {...target, blocks: {...target.blocks, _blocks: filtered}};
};

const stageOf = (): Any => {
    const runtime = engine.vm?.runtime as Any;
    return runtime?.getTargetForStage?.() ?? runtime?.getEditingStage?.() ?? null;
};

const buildSource = (targetId: string, pageId: string): {source: string; unsupported: string[]} => {
    const target = targetById(targetId);
    if (!target) { return {source: '', unsupported: []}; }
    try {
        return projectTarget(pageTarget(target, pageId), stageOf());
    } catch (err) {
        return {source: `/* 投影失败：${err instanceof Error ? err.message : String(err)} */\n`, unsupported: []};
    }
};

const markersFromErrors = (monaco: Monaco, errors: string[]): Any[] => errors.map(msg => {
    const m = /第\s*(\d+)\s*行[：:]\s*(.*)/.exec(msg);
    const line = m ? Math.max(1, Number(m[1])) : 1;
    return {
        severity: monaco.MarkerSeverity.Error,
        startLineNumber: line, startColumn: 1,
        endLineNumber: line, endColumn: 200,
        message: m ? m[2] : msg,
        source: 'copper'
    };
});

const CopperCodePanel: React.FC<{
    targetId: string;
    fileId?: string | null;
    following?: boolean;
}> = ({targetId, fileId}) => {
    const themeRev = useThemeRevision();
    const followed = useSyncExternalStore(onCurrentFileChanged, () => (targetId ? currentFileOf(targetId) : ''));
    const pageId = useMemo(() => fileId || followed || firstFileId(targetId), [fileId, followed, targetId]);

    const hostRef = useRef<HTMLDivElement>(null);
    const editorRef = useRef<Any>(null);
    const modelRef = useRef<Any>(null);
    const monacoRef = useRef<Monaco | null>(null);
    const lastGeneratedRef = useRef('');
    const dirtyRef = useRef(false);
    const focusedRef = useRef(false);
    const pendingRefreshRef = useRef(false);
    const refreshTimer = useRef<number | null>(null);
    const applyingRef = useRef(false);
    const liveCheckTimer = useRef<number | null>(null);

    const [ready, setReady] = useState(false);
    const [status, setStatus] = useState<{kind: 'ok' | 'dirty' | 'error' | 'applied'; text: string}>({kind: 'ok', text: t('已与积木同步')});
    const [unsupported, setUnsupported] = useState<string[]>([]);

    const setEditorValue = useCallback((value: string): void => {
        const model = modelRef.current;
        if (!model) { return; }
        const prev = model.getValue();
        if (prev !== value) {
            model.setValue(value);
        }
        lastGeneratedRef.current = value;
        dirtyRef.current = false;
        pendingRefreshRef.current = false;
        setStatus({kind: 'ok', text: t('已与积木同步')});
    }, []);

    const refreshFromBlocks = useCallback((force: boolean): void => {
        if (!targetId) { return; }
        const res = buildSource(targetId, pageId);
        setUnsupported(res.unsupported);
        const model = modelRef.current;
        if (!model) { return; }
        const current = model.getValue();
        if (!force && dirtyRef.current && current !== lastGeneratedRef.current) {
            pendingRefreshRef.current = true;
            return;
        }
        setEditorValue(res.source);
        if (monacoRef.current) {
            monacoRef.current.editor.setModelMarkers(model, 'copper', []);
        }
    }, [pageId, setEditorValue, targetId]);

    const scheduleRefresh = useCallback((delay = 260): void => {
        if (applyingRef.current) { return; }
        if (refreshTimer.current !== null) { window.clearTimeout(refreshTimer.current); }
        refreshTimer.current = window.setTimeout(() => {
            refreshTimer.current = null;
            if (focusedRef.current && !dirtyRef.current) {
                pendingRefreshRef.current = true;
                return;
            }
            refreshFromBlocks(false);
        }, delay);
    }, [refreshFromBlocks]);

    const validate = useCallback((text: string): {errors: string[]; target: Any; res: ReturnType<typeof parseCopperToXml> | null} => {
        const target = targetById(targetId);
        if (!target) { return {errors: [t('找不到当前角色')], target: null, res: null}; }
        const stage = stageOf();
        const vars = collectVariables(target, stage);
        const procs: ProcInfo[] = collectProcedures(target?.blocks?._blocks ?? {});
        let res: ReturnType<typeof parseCopperToXml>;
        try {
            res = parseCopperToXml(text, vars, procs);
        } catch (err) {
            return {errors: [err instanceof Error ? err.message : String(err)], target, res: null};
        }
        return {errors: res.errors, target, res};
    }, [targetId]);

    const applyToBlocks = useCallback(async (): Promise<void> => {
        const model = modelRef.current;
        const monaco = monacoRef.current;
        if (!model || !monaco) { return; }
        const text = model.getValue();
        const {errors, target, res} = validate(text);
        monaco.editor.setModelMarkers(model, 'copper', markersFromErrors(monaco, errors));
        if (errors.length || !res || !target) {
            setStatus({kind: 'error', text: errors[0] ?? t('解析失败')});
            return;
        }
        // 找一个正在显示这个角色的积木工作区
        let ws: Any = null;
        forEachWorkspace((candidate, id) => {
            if (!ws && id === targetId && candidate && !candidate.isFlyout) { ws = candidate; }
        });
        if (!ws) {
            setStatus({kind: 'error', text: t('没找到这个角色的积木工作区（请保持左侧积木栏可见）')});
            return;
        }
        applyingRef.current = true;
        try {
            const blockly = await loadBlockly();
            // 先把新变量挂进 Blockly 工作区（沿用解析器给的 id，积木字段直接引用）
            for (const v of res.variables as VarInfo[]) {
                if (!ws.getVariableById?.(v.id)) {
                    try {
                        ws.createVariable(v.name, v.isList ? 'list' : '', v.id, false);
                    } catch { /* 同名变量可能已存在：下面按名字兜底 */ }
                }
                try {
                    const stage = stageOf();
                    if (stage && !stage.lookupVariableById?.(v.id)) {
                        stage.createVariable(v.id, v.name, v.isList ? 'list' : '', false);
                    }
                } catch { /* VM 会在积木创建时按字段自动补建 */ }
            }
            const doc = new DOMParser().parseFromString(res.xml, 'text/xml');
            const parseErr = doc.querySelector('parsererror');
            if (parseErr) { throw new Error(parseErr.textContent || 'XML 生成有误'); }
            // 广播消息在 Blockly 里是 broadcast_msg 类型的变量：字段必须带这个变量的 id，
            // 否则 domToWorkspace 会按空类型建变量，报 “Variable type doesn't match this field”。
            const stageForBroadcast = stageOf();
            let broadcastSeq = 0;
            const ensureBroadcast = (rawName: string): string => {
                const name = rawName.trim() || '消息';
                let existingId = '';
                try {
                    const known = ws.getVariable?.(name, 'broadcast_msg');
                    if (known?.getId) { existingId = String(known.getId()); }
                } catch { /* ignore */ }
                if (!existingId && stageForBroadcast?.variables) {
                    for (const [id, v] of Object.entries(stageForBroadcast.variables as Record<string, Any>)) {
                        if (v && v.type === 'broadcast_msg' && String(v.name) === name) { existingId = id; break; }
                    }
                }
                const id = existingId || `bm_${Date.now().toString(36)}_${++broadcastSeq}_${Math.random().toString(36).slice(2, 6)}`;
                try {
                    if (!ws.getVariableById?.(id)) {
                        ws.createVariable(name, 'broadcast_msg', id, false);
                    }
                } catch { /* ignore */ }
                try {
                    if (stageForBroadcast && !stageForBroadcast.lookupVariableById?.(id)) {
                        stageForBroadcast.createVariable(id, name, 'broadcast_msg', false);
                    }
                } catch { /* ignore */ }
                return id;
            };
            for (const f of Array.from(doc.querySelectorAll('field[name="BROADCAST_OPTION"]'))) {
                const fid = ensureBroadcast(f.textContent || '消息');
                f.setAttribute('id', fid);
                f.setAttribute('variabletype', 'broadcast_msg');
            }
            // 保留原页面的变量映射：解析时沿用已有变量 id，所以直接重建积木即可
            ws.clear();
            const created = blockly.Xml.domToWorkspace(doc.documentElement, ws);
            const ids: string[] = (Array.isArray(created) ? created : [])
                .map((x: Any) => (typeof x === 'string' ? x : x?.id))
                .filter((x: Any): x is string => typeof x === 'string' && !!x);
            if (ids.length) {
                try { claim(targetId, pageId, ids); } catch { /* ignore */ }
            }
            try {
                engine.vm.runtime.emitTargetBlocksChanged?.(targetId, ['code', {changed: ids, removed: []}]);
            } catch { /* ignore */ }
            setStatus({kind: 'applied', text: t('已应用到积木 · {n} 块', {n: res.blockCount})});
            lastGeneratedRef.current = text;
            dirtyRef.current = false;
            window.setTimeout(() => {
                applyingRef.current = false;
                refreshFromBlocks(true);
            }, 60);
        } catch (err) {
            applyingRef.current = false;
            const msg = err instanceof Error ? err.message : String(err);
            setStatus({kind: 'error', text: t('应用到积木失败：{message}', {message: msg})});
        }
    }, [pageId, refreshFromBlocks, targetId, validate]);

    // 创建 Monaco 编辑器
    useEffect(() => {
        let alive = true;
        let contentSub: Any = null;
        let focusSub: Any = null;
        let blurSub: Any = null;
        void (async () => {
            const monaco = await loadMonaco();
            if (!alive || !hostRef.current) { return; }
            monacoRef.current = monaco;
            ensureCopperLanguage(monaco);
            applyFileTheme(monaco);
            const initial = buildSource(targetId, pageId);
            const model = monaco.editor.createModel(initial.source, LANG_ID);
            modelRef.current = model;
            lastGeneratedRef.current = initial.source;
            dirtyRef.current = false;
            setUnsupported(initial.unsupported);
            const settings = getSettings();
            const editor = monaco.editor.create(hostRef.current, {
                ...baseOptions(),
                ...settingsOptions(settings, false),
                model,
                theme: MONACO_THEME,
                minimap: {enabled: false},
                lineNumbers: 'on',
                lineNumbersMinChars: 3,
                folding: true,
                wordWrap: 'off',
                fixedOverflowWidgets: true,
                automaticLayout: true,
                scrollBeyondLastLine: false,
                padding: {top: 8, bottom: 12},
                fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
                fontSize: 13,
                tabSize: 4,
                insertSpaces: true,
                renderLineHighlight: 'line',
                contextmenu: true
            });
            editorRef.current = editor;
            contentSub = editor.onDidChangeModelContent(() => {
                const val = model.getValue();
                const dirty = val !== lastGeneratedRef.current;
                dirtyRef.current = dirty;
                if (dirty) {
                    setStatus({kind: 'dirty', text: t('代码有改动 · 尚未应用到积木')});
                    if (liveCheckTimer.current !== null) { window.clearTimeout(liveCheckTimer.current); }
                    liveCheckTimer.current = window.setTimeout(() => {
                        liveCheckTimer.current = null;
                        const {errors} = validate(model.getValue());
                        monaco.editor.setModelMarkers(model, 'copper', markersFromErrors(monaco, errors));
                    }, 420);
                } else {
                    monaco.editor.setModelMarkers(model, 'copper', []);
                    setStatus({kind: 'ok', text: t('已与积木同步')});
                }
            });
            focusSub = editor.onDidFocusEditorText(() => { focusedRef.current = true; });
            blurSub = editor.onDidBlurEditorText(() => {
                focusedRef.current = false;
                if (pendingRefreshRef.current && !dirtyRef.current) {
                    pendingRefreshRef.current = false;
                    refreshFromBlocks(false);
                }
            });
            setReady(true);
        })();
        return () => {
            alive = false;
            contentSub?.dispose?.();
            focusSub?.dispose?.();
            blurSub?.dispose?.();
            if (refreshTimer.current !== null) { window.clearTimeout(refreshTimer.current); refreshTimer.current = null; }
            if (liveCheckTimer.current !== null) { window.clearTimeout(liveCheckTimer.current); liveCheckTimer.current = null; }
            editorRef.current?.dispose?.();
            editorRef.current = null;
            modelRef.current?.dispose?.();
            modelRef.current = null;
            monacoRef.current = null;
        };
        // 只在面板首次挂载时创建；切角色/页走下面的 effect 刷新投影
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 切换角色 / 积木页：重置代码
    useEffect(() => {
        if (!ready) { return; }
        refreshFromBlocks(true);
    }, [ready, targetId, pageId, refreshFromBlocks]);

    // 主题切换
    useEffect(() => {
        if (!ready || !monacoRef.current) { return; }
        applyFileTheme(monacoRef.current);
    }, [themeRev, ready]);

    // 监听积木 / 页面 / VM 变化，自动把积木重新投影成代码
    useEffect(() => {
        if (!ready) { return undefined; }
        const runtime = engine.vm?.runtime as Any;
        const onVm = (id?: string): void => {
            if (typeof id === 'string' && id && id !== targetId) { return; }
            scheduleRefresh();
        };
        const events = ['targetBlocksChanged', 'targetsUpdate', 'workspaceUpdate'];
        for (const ev of events) {
            try { runtime?.on?.(ev, onVm); } catch { /* ignore */ }
        }
        const offFiles = onCodeFilesChanged(() => scheduleRefresh(120));
        const offCurrent = onCurrentFileChanged(() => scheduleRefresh(120));
        // 直接盯住积木工作区的变更事件（最及时）
        let attached: Any = null;
        let wsListener: Any = null;
        const attach = (): void => {
            let found: Any = null;
            forEachWorkspace((candidate, id) => {
                if (!found && id === targetId && candidate && !candidate.isFlyout) { found = candidate; }
            });
            if (!found || found === attached) { return; }
            if (attached && wsListener) {
                try { attached.removeChangeListener?.(wsListener); } catch { /* ignore */ }
            }
            attached = found;
            wsListener = (e: Any): void => {
                const type = e?.type;
                if (type === 'viewportChange' || type === 'selected' || type === 'click' || type === 'scrollbar') { return; }
                scheduleRefresh();
            };
            try { found.addChangeListener?.(wsListener); } catch { /* ignore */ }
        };
        attach();
        const attachTimer = window.setInterval(() => {
            if (applyingRef.current) { return; }
            attach();
            if (!attached) { scheduleRefresh(800); }
        }, 900);
        return () => {
            for (const ev of events) {
                try { runtime?.off?.(ev, onVm); } catch { /* ignore */ }
            }
            offFiles();
            offCurrent();
            window.clearInterval(attachTimer);
            if (attached && wsListener) {
                try { attached.removeChangeListener?.(wsListener); } catch { /* ignore */ }
            }
        };
    }, [ready, scheduleRefresh, targetId]);

    // Ctrl+Enter 应用
    useEffect(() => {
        if (!ready) { return undefined; }
        const onKey = (e: KeyboardEvent): void => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && focusedRef.current) {
                e.preventDefault();
                void applyToBlocks();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [applyToBlocks, ready]);

    const lineCount = useMemo(() => {
        const model = modelRef.current;
        return model ? model.getLineCount() : 0;
        // status 变化时顺便刷新行数显示
    }, [status, ready]);

    return (
        <div className="copper-code-pane">
            <div className="cc-head">
                <div className="cc-title">
                    <span className="cc-title-icon"><LuCodeXml /></span>
                    <div className="cc-title-text">
                        <strong>Copper</strong>
                        <span>{t('Float IDE 语法 · 积木 ⇄ 代码')}</span>
                    </div>
                </div>
                <div className="cc-head-actions">
                    <button type="button" className="cc-btn" title={t('从积木重新生成代码')} onClick={() => refreshFromBlocks(true)}>
                        <LuRefreshCw /> {t('从积木刷新')}
                    </button>
                    <button type="button" className="cc-btn cc-btn-primary" title={t('把代码解析成积木（Ctrl+Enter）')} onClick={() => void applyToBlocks()}>
                        <LuWandSparkles /> {t('应用到积木')}
                    </button>
                </div>
            </div>
            <div className="cc-body">
                <div className="cc-editor" ref={hostRef} />
                {!ready ? <div className="cc-loading">{t('正在加载 Copper 编辑器…')}</div> : null}
            </div>
            <div className={`cc-foot is-${status.kind}`}>
                <span className="cc-status">
                    {status.kind === 'error' ? <LuTriangleAlert /> : <LuCheck />}
                    {status.text}
                </span>
                <span className="cc-meta">
                    {unsupported.length ? <em title={unsupported.join(', ')}>{t('{n} 个暂不支持的积木', {n: unsupported.length})}</em> : null}
                    <span>{t('{n} 行', {n: lineCount})}</span>
                    <span>{t('Ctrl + Enter 应用')}</span>
                </span>
            </div>
        </div>
    );
};

export default CopperCodePanel;