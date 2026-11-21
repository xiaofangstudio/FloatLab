/* FloatLab Copper bridge.
 * Compiles the Copper block stacks in the current workspace into Copper source
 * and runs them in the embedded Rust/wasm kernel. Scratch blocks keep running
 * on scratch-vm; Copper blocks are additive and never break a normal project.
 */
import {COPPER_BLOCKS} from './float-copper-catalog.js';

const SPEC_BY_TYPE = {};
COPPER_BLOCKS.forEach(spec => {
    SPEC_BY_TYPE[spec.type] = spec;
});

const WASM_URL = 'copper/copper.wasm';
let wasmPromise = null;

const loadCopper = () => {
    if (!wasmPromise) {
        wasmPromise = (async () => {
            const response = await fetch(WASM_URL);
            if (!response.ok) throw new Error(`Copper wasm 加载失败（HTTP ${response.status}）`);
            let instance;
            try {
                instance = (await WebAssembly.instantiateStreaming(response.clone(), {})).instance;
            } catch (e) {
                const bytes = await response.arrayBuffer();
                instance = (await WebAssembly.instantiate(bytes, {})).instance;
            }
            return instance.exports;
        })();
    }
    return wasmPromise;
};

const runSource = async source => {
    const ex = await loadCopper();
    const encoder = new TextEncoder();
    const bytes = encoder.encode(source);
    if (bytes.length > 65536) throw new Error('Copper 源码超过 64 KB，暂不支持');
    const ptr = ex.copper_src_ptr();
    new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
    const code = ex.copper_run(ptr, bytes.length);
    const outPtr = ex.copper_out_ptr();
    const outLen = ex.copper_out_len();
    const output = new TextDecoder().decode(new Uint8Array(ex.memory.buffer, outPtr, outLen));
    return {code, output};
};

const IDENTIFIER_PARAMS = new Set([
    'i', 'j', 'k', 'v', 'name', 'ch', 'key', 'obj', 'p', 'self',
    '名称', '类名', '父类', '方法名', '字段', '变量名', '对象', '键'
]);

const defaultFor = param => {
    if (!param) return '0';
    const p = String(param);
    if (p.includes('条件') || p === 'cond') return 'true';
    if (p.includes('文本') || p.includes('问题')) return '""';
    if (p === '键') return '"k"';
    if (p.includes('类名')) return 'Person';
    if (p.includes('父类')) return 'Object';
    if (p.includes('方法名')) return 'method';
    if (IDENTIFIER_PARAMS.has(p)) return p === 'ch' ? 'ch' : p === 'obj' ? 'obj' : p;
    if (p.includes('列表')) return 'xs';
    if (p.includes('字典')) return 'd';
    if (p.includes('表达式')) return '0';
    return '0';
};

const fieldText = (block, name) => {
    const field = block.getField && block.getField(name);
    if (field && field.getText) return field.getText();
    if (block.getFieldValue) return block.getFieldValue(name);
    return '';
};

const isCopper = type => type && type.indexOf('copper_') === 0;

const inputNameFor = (spec, index) => {
    if (spec.params && spec.params.length) return `ARG${index}`;
    if (spec.inputs && spec.inputs.length) return spec.inputs[index];
    return null;
};

const paramFor = (spec, index) => (spec.params && spec.params[index]) || null;

const sourceFromChild = (block, param) => {
    if (!block) return null;
    const type = block.type;

    if (type === 'math_number' || type === 'math_whole_number' ||
        type === 'math_positive_number' || type === 'math_positive_integer' ||
        type === 'math_integer') {
        return String(fieldText(block, 'NUM'));
    }
    if (type === 'text') {
        const value = String(fieldText(block, 'TEXT'));
        return IDENTIFIER_PARAMS.has(param) ? value : JSON.stringify(value);
    }
    if (type === 'logic_boolean') {
        return String(fieldText(block, 'BOOL')) === 'TRUE' ? 'true' : 'false';
    }
    if (type === 'variables_get') {
        return fieldText(block, 'VAR');
    }
    if (type === 'operator_add') return `(${sourceFromChild(block.getInputTargetBlock('NUM1'), null) || 0} + ${
        sourceFromChild(block.getInputTargetBlock('NUM2'), null) || 0})`;
    if (type === 'operator_subtract') return `(${sourceFromChild(block.getInputTargetBlock('NUM1'), null) || 0} - ${
        sourceFromChild(block.getInputTargetBlock('NUM2'), null) || 0})`;
    if (type === 'operator_multiply') return `(${sourceFromChild(block.getInputTargetBlock('NUM1'), null) || 0} * ${
        sourceFromChild(block.getInputTargetBlock('NUM2'), null) || 0})`;
    if (type === 'operator_divide') return `(${sourceFromChild(block.getInputTargetBlock('NUM1'), null) || 0} / ${
        sourceFromChild(block.getInputTargetBlock('NUM2'), null) || 1})`;
    if (type === 'operator_mod') return `mod(${sourceFromChild(block.getInputTargetBlock('NUM1'), null) || 0}, ${
        sourceFromChild(block.getInputTargetBlock('NUM2'), null) || 1})`;
    if (type === 'operator_equals') return `eq(${sourceFromChild(block.getInputTargetBlock('OPERAND1'), null) || 0}, ${
        sourceFromChild(block.getInputTargetBlock('OPERAND2'), null) || 0})`;
    if (type === 'operator_lt') return `lt(${sourceFromChild(block.getInputTargetBlock('OPERAND1'), null) || 0}, ${
        sourceFromChild(block.getInputTargetBlock('OPERAND2'), null) || 0})`;
    if (type === 'operator_gt') return `gt(${sourceFromChild(block.getInputTargetBlock('OPERAND1'), null) || 0}, ${
        sourceFromChild(block.getInputTargetBlock('OPERAND2'), null) || 0})`;
    if (type === 'operator_and') return `and(${sourceFromChild(block.getInputTargetBlock('OPERAND1'), '条件') || 'true'}, ${
        sourceFromChild(block.getInputTargetBlock('OPERAND2'), '条件') || 'true'})`;
    if (type === 'operator_or') return `or(${sourceFromChild(block.getInputTargetBlock('OPERAND1'), '条件') || 'true'}, ${
        sourceFromChild(block.getInputTargetBlock('OPERAND2'), '条件') || 'true'})`;
    if (type === 'operator_not') return `not(${sourceFromChild(block.getInputTargetBlock('OPERAND'), '条件') || 'true'})`;
    if (type === 'operator_join') return `join(${sourceFromChild(block.getInputTargetBlock('STRING1'), '文本') || '""'}, ${
        sourceFromChild(block.getInputTargetBlock('STRING2'), '文本') || '""'})`;
    if (type === 'operator_length') return `strlen(${sourceFromChild(block.getInputTargetBlock('STRING'), '文本') || '""'})`;
    if (type === 'operator_letter_of') return `char(${sourceFromChild(block.getInputTargetBlock('STRING'), '文本') || '""'}, ${
        sourceFromChild(block.getInputTargetBlock('LETTER'), null) || 1})`;
    if (type === 'operator_contains') return `contain(${sourceFromChild(block.getInputTargetBlock('STRING1'), '文本') || '""'}, ${
        sourceFromChild(block.getInputTargetBlock('STRING2'), '文本') || '""'})`;
    if (type === 'operator_round') return `round(${sourceFromChild(block.getInputTargetBlock('NUM'), null) || 0})`;
    if (type === 'operator_mathop') {
        const op = String(fieldText(block, 'OPERATOR') || '').toLowerCase();
        const allowed = ['abs', 'floor', 'ceiling', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'exp'];
        const mapped = op === 'ceiling' ? 'ceil' : op === 'ln' ? 'log' : op;
        if (allowed.indexOf(op) >= 0) return `${mapped}(${sourceFromChild(block.getInputTargetBlock('NUM'), null) || 0})`;
    }

    if (isCopper(type)) {
        const spec = SPEC_BY_TYPE[type];
        if (spec && spec.reporter) return fillMessage(block, spec);
    }
    return null;
};

const fillMessage = (block, spec) => {
    return String(spec.message).replace(/%(\d+)/g, (match, digit) => {
        const index = Number(digit) - 1;
        const name = inputNameFor(spec, index);
        const param = paramFor(spec, index);
        const child = name ? block.getInputTargetBlock(name) : null;
        return sourceFromChild(child, param) || defaultFor(param);
    });
};

const statementFromBlock = (block, indent) => {
    const spec = SPEC_BY_TYPE[block.type];
    if (!spec) return '';
    if (spec.hat) return '';
    if (spec.message.indexOf(' / ') >= 0) {
        // The catalog lists alternative spellings in one line; pick nothing rather than emit invalid source.
        return '';
    }
    const line = fillMessage(block, spec);
    let out = `${indent}${line}\n`;
    if (spec.body) {
        const firstChild = block.getInputTargetBlock('SUBSTACK');
        const childSource = childStatements(firstChild, `${indent}    `);
        out += childSource || `${indent}    /* 空 */\n`;
    }
    return out;
};

const childStatements = (firstBlock, indent) => {
    let out = '';
    let current = firstBlock;
    while (current) {
        out += statementFromBlock(current, indent);
        current = current.getNextBlock();
    }
    return out;
};

const generateCopperSource = workspace => {
    if (!workspace) return '';
    const tops = workspace.getTopBlocks(true);
    let source = '';
    for (const top of tops) {
        let current = top;
        if (current.type === 'event_whenflagclicked' || current.type === 'event_whenkeypressed' ||
            current.type === 'event_whenbroadcastreceived') {
            current = current.getNextBlock();
        }
        while (current) {
            if (!isCopper(current.type)) break;
            const spec = SPEC_BY_TYPE[current.type];
            if (spec && !spec.reporter) source += statementFromBlock(current, '');
            current = current.getNextBlock();
        }
    }
    return source;
};

const workspaceHasCopper = workspace => {
    if (!workspace) return false;
    return workspace.getAllBlocks(false).some(block => isCopper(block.type));
};

const runWorkspace = async workspace => {
    if (!workspaceHasCopper(workspace)) return null;
    const source = generateCopperSource(workspace);
    if (!source.trim()) return null;
    const result = await runSource(source);
    return {...result, source};
};

export {
    generateCopperSource,
    runSource,
    runWorkspace,
    workspaceHasCopper
};
