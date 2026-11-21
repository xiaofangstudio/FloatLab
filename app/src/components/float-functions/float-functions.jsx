import React from 'react';
import styles from './float-functions.css';

const RETURN_OPTIONS = [
    {value: 'statement', label: '无返回值'},
    {value: 'reporter', label: '返回文本/数字'},
    {value: 'boolean', label: '返回布尔'}
];

const KIND_OPTIONS = ['普通函数', '遍历函数', '指针函数'];

const xmlEscape = value => String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const splitParams = value => value
    .split(/[,，]/)
    .map(item => item.trim())
    .filter(Boolean);

const getWorkspace = () => window.floatLabBlockly;

const getDefinitionForBlock = block => {
    if (!block) return null;
    if (block.type === 'procedures_definition') return block;
    if (block.type === 'procedures_prototype') {
        return block.getSurroundParent && block.getSurroundParent();
    }
    if (block.type === 'procedures_call') {
        const ScratchBlocks = window.floatLabScratchBlocks;
        const ws = block.workspace && block.workspace.targetWorkspace ?
            block.workspace.targetWorkspace : getWorkspace();
        if (ScratchBlocks && ScratchBlocks.Procedures) {
            return ScratchBlocks.Procedures.getDefineBlock(block.getProcCode(), ws);
        }
    }
    return null;
};

const definitionName = block => {
    if (!block) return '函数';
    const prototype = block.getInput && block.getInput('custom_block');
    const inner = prototype && prototype.connection && prototype.connection.targetBlock();
    if (inner && inner.getProcCode) {
        return inner.getProcCode().replace(/%[sbn]/g, '').trim() || '函数';
    }
    return '函数';
};

const definitionReturn = block => {
    if (!block) return 'statement';
    const descendants = block.getDescendants ? block.getDescendants(false) : [];
    const returnBlock = descendants.find(item => item.type === 'procedures_return');
    if (!returnBlock) return 'statement';
    const valueBlock = returnBlock.getInputTargetBlock && returnBlock.getInputTargetBlock('VALUE');
    return valueBlock && valueBlock.type === 'logic_boolean' ? 'boolean' : 'reporter';
};

const setBlockVisible = (block, visible) => {
    const root = block && block.getSvgRoot && block.getSvgRoot();
    if (root) root.style.display = visible ? '' : 'none';
};

const FloatFunctions = () => {
    const [open, setOpen] = React.useState(false);
    const [mode, setMode] = React.useState('new');
    const [activeId, setActiveId] = React.useState(null);
    const [draft, setDraft] = React.useState({
        name: '新建函数',
        params: '',
        returnType: 'statement',
        kind: KIND_OPTIONS[0]
    });
    const workspaceRef = React.useRef(null);
    const rootRef = React.useRef(null);
    const stateRef = React.useRef({open: false, activeId: null});
    const draftRef = React.useRef(draft);
    draftRef.current = draft;
    stateRef.current = {open, activeId};

    const setWorkspaceMode = on => {
        const ws = workspaceRef.current || getWorkspace();
        const wsElement = ws && ws.getParentSvg && ws.getParentSvg().parentElement;
        if (wsElement) wsElement.classList.toggle('float-function-mode', on);
    };

    const showOnly = id => {
        const ws = workspaceRef.current || getWorkspace();
        if (!ws) return;
        ws.getTopBlocks(true).forEach(block => {
            setBlockVisible(block, block.id === id);
            if (block.id === id) block.render();
        });
        ws.render();
        if (id) {
            const target = ws.getBlockById(id);
            if (target) ws.centerOnBlock(id);
        }
    };

    const showNormal = () => {
        const ws = workspaceRef.current || getWorkspace();
        if (!ws) return;
        ws.getTopBlocks(true).forEach(block => {
            setBlockVisible(block, block.type !== 'procedures_definition');
        });
        ws.render();
    };

    const close = () => {
        setOpen(false);
        setActiveId(null);
        setMode('new');
        setWorkspaceMode(false);
        showNormal();
        window.dispatchEvent(new CustomEvent('floatlab-refresh-toolbox'));
    };

    const startNew = () => {
        const ws = getWorkspace();
        workspaceRef.current = ws;
        setOpen(true);
        setMode('new');
        setActiveId(null);
        setDraft({
            name: '新建函数',
            params: '',
            returnType: 'statement',
            kind: KIND_OPTIONS[0]
        });
        setWorkspaceMode(true);
        showOnly(null);
        if (rootRef.current) rootRef.current.focus();
    };

    const enterEdit = definition => {
        if (!definition) return;
        const ws = getWorkspace();
        workspaceRef.current = ws;
        setOpen(true);
        setMode('edit');
        setActiveId(definition.id);
        setDraft(previous => ({
            ...previous,
            name: definitionName(definition),
            returnType: definitionReturn(definition)
        }));
        setWorkspaceMode(true);
        showOnly(definition.id);
    };

    React.useEffect(() => {
        const vm = window.vm;
        if (!vm || !vm.addListener) return undefined;
        const onWorkspaceUpdate = () => {
            window.setTimeout(() => {
                const state = stateRef.current;
                if (state.open && state.activeId) showOnly(state.activeId);
                else showNormal();
            }, 0);
        };
        vm.addListener('workspaceUpdate', onWorkspaceUpdate);
        return () => vm.removeListener('workspaceUpdate', onWorkspaceUpdate);
    }, []);

    React.useEffect(() => {
        const onNew = () => startNew();
        window.addEventListener('floatlab-new-function', onNew);

        let lastWorkspace = null;
        let dblHandler = null;
        let contextHandler = null;

        const attach = () => {
            const ws = getWorkspace();
            if (!ws || ws === lastWorkspace) return;
            if (lastWorkspace && lastWorkspace.getParentSvg()) {
                const oldSvg = lastWorkspace.getParentSvg();
                if (dblHandler) oldSvg.removeEventListener('dblclick', dblHandler, true);
            }
            lastWorkspace = ws;
            workspaceRef.current = ws;
            showNormal();

            dblHandler = event => {
                const element = event.target.closest && event.target.closest('.blocklyDraggable');
                const id = element && element.getAttribute('data-id');
                const block = id && ws.getBlockById(id);
                const definition = getDefinitionForBlock(block);
                if (!definition) return;
                event.preventDefault();
                event.stopPropagation();
                enterEdit(definition);
            };
            ws.getParentSvg().addEventListener('dblclick', dblHandler, true);

            contextHandler = event => {
                const flyout = event.target.closest && event.target.closest('.blocklyFlyout');
                if (!flyout) return;
                const element = event.target.closest('.blocklyDraggable');
                const id = element && element.getAttribute('data-id');
                const flyoutWorkspace = ws.getFlyout && ws.getFlyout() && ws.getFlyout().getWorkspace();
                const block = id && (flyoutWorkspace ? flyoutWorkspace.getBlockById(id) : ws.getBlockById(id));
                const definition = getDefinitionForBlock(block);
                if (!definition) return;
                event.preventDefault();
                event.stopPropagation();
                enterEdit(definition);
            };
            document.addEventListener('contextmenu', contextHandler, true);
        };

        const timer = window.setInterval(attach, 500);
        attach();

        return () => {
            window.clearInterval(timer);
            window.removeEventListener('floatlab-new-function', onNew);
            if (lastWorkspace && lastWorkspace.getParentSvg() && dblHandler) {
                lastWorkspace.getParentSvg().removeEventListener('dblclick', dblHandler, true);
            }
            if (contextHandler) document.removeEventListener('contextmenu', contextHandler, true);
        };
    }, []);

    const createFunction = () => {
        const ws = workspaceRef.current || getWorkspace();
        if (!ws) return;
        const name = draftRef.current.name.trim() || '新建函数';
        const params = splitParams(draftRef.current.params);
        const procCode = params.length ? `${name} ${params.map(() => '%s').join(' ')}` : name;
        const returnType = draftRef.current.returnType;
        const argumentIds = params.map((param, index) => `floatarg_${index}_${param}`);
        const returnCode = returnType === 'boolean' ? '2' : (returnType === 'reporter' ? '1' : '0');
        const mutation = [
            `<mutation proccode="${xmlEscape(procCode)}"`,
            ` argumentids="${xmlEscape(JSON.stringify(argumentIds))}"`,
            ` argumentnames="${xmlEscape(JSON.stringify(params))}"`,
            ` argumentdefaults="${xmlEscape(JSON.stringify(params.map(() => '')))}"`,
            ` warp="false"`,
            returnCode !== '0' ? ` return="${returnCode}"` : '',
            '></mutation>'
        ].join('');
        const xml = [
            '<xml><block type="procedures_definition" x="160" y="90">',
            '<statement name="custom_block"><shadow type="procedures_prototype">',
            mutation,
            '</shadow></statement></block></xml>'
        ].join('');
        const dom = window.floatLabScratchBlocks.Xml.textToDom(xml).firstChild;
        const definition = window.floatLabScratchBlocks.Xml.domToBlock(dom, ws);
        definition.render();
        setBlockVisible(definition, true);

        if (returnType !== 'statement') {
            const prototype = definition.getInput('custom_block').connection.targetBlock();
            const returnBlock = ws.newBlock('procedures_return');
            returnBlock.initSvg();
            if (returnType === 'boolean') {
                const boolShadow = window.floatLabScratchBlocks.Xml.domToBlock(
                    window.floatLabScratchBlocks.Xml.textToDom(
                        '<xml><block type="logic_boolean"><field name="BOOL">TRUE</field></block></xml>'
                    ).firstChild,
                    ws
                );
                boolShadow.render();
                returnBlock.getInput('VALUE').connection.connect(boolShadow.outputConnection);
            } else {
                const textShadow = window.floatLabScratchBlocks.Xml.domToBlock(
                    window.floatLabScratchBlocks.Xml.textToDom(
                        '<xml><block type="text"><field name="TEXT">返回值</field></block></xml>'
                    ).firstChild,
                    ws
                );
                textShadow.render();
                returnBlock.getInput('VALUE').connection.connect(textShadow.outputConnection);
            }
            definition.nextConnection.connect(returnBlock.previousConnection);
            returnBlock.render();
        }

        definition.floatFunctionMeta = {
            returnType,
            kind: draftRef.current.kind
        };
        const vm = window.vm;
        if (vm && vm.blockListener && vm.editingTarget) {
            const definitionDom = window.floatLabScratchBlocks.Xml.blockToDom(definition);
            vm.blockListener({type: 'create', blockId: definition.id, xml: definitionDom});
        }
        enterEdit(definition);
    };

    if (!open) return null;

    return (
        <div className={styles.root} ref={rootRef}>
            {mode === 'new' ? (
                <div className={styles.createStage}>
                    <div className={styles.createCard}>
                        <div className={styles.kicker}>FUNCTION / 新建函数</div>
                        <h2 className={styles.title}>新建函数</h2>
                        <label className={styles.field}>
                            <span>函数名</span>
                            <input
                                autoFocus
                                value={draft.name}
                                onChange={event => setDraft({...draft, name: event.target.value})}
                                placeholder="例如：计算速度"
                            />
                        </label>
                        <div className={styles.twoColumns}>
                            <label className={styles.field}>
                                <span>返回类型</span>
                                <select
                                    value={draft.returnType}
                                    onChange={event => setDraft({...draft, returnType: event.target.value})}
                                >
                                    {RETURN_OPTIONS.map(option => (
                                        <option key={option.value} value={option.value}>{option.label}</option>
                                    ))}
                                </select>
                            </label>
                            <label className={styles.field}>
                                <span>函数类型</span>
                                <select
                                    value={draft.kind}
                                    onChange={event => setDraft({...draft, kind: event.target.value})}
                                >
                                    {KIND_OPTIONS.map(kind => (
                                        <option key={kind} value={kind}>{kind}</option>
                                    ))}
                                </select>
                            </label>
                        </div>
                        <label className={styles.field}>
                            <span>参数（用逗号分隔，可留空）</span>
                            <input
                                value={draft.params}
                                onChange={event => setDraft({...draft, params: event.target.value})}
                                placeholder="例如：半径, 精度"
                            />
                        </label>
                        <p className={styles.hint}>
                            函数会待在函数抽屉里，不会占用主工作区；创建后可直接从左侧抽屉调用。
                        </p>
                        <div className={styles.actions}>
                            <button className={styles.primary} onClick={createFunction}>创建并编辑</button>
                            <button className={styles.ghost} onClick={close}>取消</button>
                        </div>
                    </div>
                </div>
            ) : (
                <div className={styles.editBar}>
                    <button className={styles.back} onClick={close}>← 退出函数</button>
                    <span className={styles.redDot} />
                    <strong className={styles.editName}>{draft.name || '函数'}</strong>
                    <span className={styles.badge}>
                        {RETURN_OPTIONS.find(option => option.value === draft.returnType)?.label}
                    </span>
                </div>
            )}
        </div>
    );
};

export default FloatFunctions;
