/**
 * FloatLab Copper 双栏工作区的「积木 ↔ 可读 Copper 源码」投影。
 *
 * 和 copper/compile.ts 生成的状态机不同，这里生成的是给人看、也能改回来的 Copper：
 *  - 运行动作 / 外观 / 侦测 / 事件：`motion.move_steps(10)` 这类「分类.完整词」写法，
 *    正常单词与英文后缀一个不少（move_steps / goto_xy / say_for_seconds …）；
 *  - 流程 / 变量 / 列表 / 文本 / 数学：直接用 Copper 自己的 if / elif / while / repeat /
 *    forever / for … to … step / for … in / 赋值 / `+=` / 方法调用语法；
 *  - Copper 标准库积木本来就是 Copper 的 `库.函数(参数)`，原样写出。
 *
 * 解析方向只认这份投影产生的 Copper 子集，外加常见的手写等价写法；认不出来会报错，
 * 绝不静默丢积木。
 */
import {STDLIB_BY_TYPE, STDLIB_SPECS, stdBlockType} from '@/blocks/copperStdlib';

export interface VmField { id?: string; name?: string; value?: unknown }
export interface VmInput { block?: string; shadow?: string }
export interface VmBlock {
    id: string;
    opcode: string;
    inputs?: Record<string, VmInput>;
    fields?: Record<string, VmField>;
    mutation?: Record<string, unknown>;
    next?: string | null;
    parent?: string | null;
    shadow?: boolean;
    topLevel?: boolean;
    x?: number;
    y?: number;
}

export interface VarInfo { id: string; name: string; isList: boolean }
export interface ProcInfo {
    proccode: string;
    display: string;
    argIds: string[];
    argNames: string[];
    argTypes: Array<'s' | 'n' | 'b' | 'c'>;
    returnType: string;
    isGlobal: boolean;
}

export interface ProjectionResult {
    source: string;
    unsupported: string[];
}

/* ───────────────────────── 命名表（积木 → Copper 可读形式） ───────────────────────── */

/** 各个可读调用名对应的 opcode、输入名（按位置）、字段名，供解析反向使用。 */
interface CallSpec {
    opcode: string;
    inputs: string[];
    fields?: string[];
    hat?: boolean;
    reporter?: boolean;
}
const CALL_REVERSE: Record<string, CallSpec> = {};
const addReverse = (name: string, opcode: string, inputs: string[], extra: Partial<CallSpec> = {}) => {
    CALL_REVERSE[name] = {opcode, inputs, ...extra};
};
const setupReverse = () => {
    addReverse('event.when_flag_clicked', 'copper_event_when_flag', [], {hat: true});
    addReverse('event.when_sprite_clicked', 'copper_event_when_sprite_click', [], {hat: true});
    addReverse('event.when_stage_clicked', 'copper_event_when_stage_click', [], {hat: true});
    addReverse('event.broadcast', 'copper_event_broadcast', ['BROADCAST_INPUT']);
    addReverse('event.broadcast_and_wait', 'copper_event_broadcast_wait', ['BROADCAST_INPUT']);
    addReverse('event.when_key_pressed', 'copper_event_when_key', [], {hat: true, fields: ['KEY_OPTION']});
    addReverse('event.when_broadcast_received', 'copper_event_when_broadcast', [], {hat: true, fields: ['BROADCAST_OPTION']});
    addReverse('motion.move_steps', 'copper_motion_move', ['STEPS']);
    addReverse('motion.turn_right', 'copper_motion_turn_right', ['DEGREES']);
    addReverse('motion.turn_left', 'copper_motion_turn_left', ['DEGREES']);
    addReverse('motion.point_in_direction', 'copper_motion_point', ['DIRECTION']);
    addReverse('motion.point_towards', 'copper_motion_point_towards', ['TOWARDS']);
    addReverse('motion.go_to_xy', 'copper_motion_goto_xy', ['X', 'Y']);
    addReverse('motion.go_to', 'copper_motion_goto', ['TO']);
    addReverse('motion.glide_to', 'copper_motion_glide_to', ['SECS', 'TO']);
    addReverse('motion.glide_to_xy', 'copper_motion_glide_xy', ['SECS', 'X', 'Y']);
    addReverse('motion.set_x', 'copper_motion_set_x', ['X']);
    addReverse('motion.change_x_by', 'copper_motion_change_x', ['DX']);
    addReverse('motion.set_y', 'copper_motion_set_y', ['Y']);
    addReverse('motion.change_y_by', 'copper_motion_change_y', ['DY']);
    addReverse('motion.if_on_edge_bounce', 'copper_motion_bounce', []);
    addReverse('motion.set_rotation_style', 'copper_motion_rotation_style', [], {fields: ['STYLE']});
    addReverse('motion.x_position', 'copper_motion_x', [], {reporter: true});
    addReverse('motion.y_position', 'copper_motion_y', [], {reporter: true});
    addReverse('motion.direction', 'copper_motion_direction', [], {reporter: true});
    addReverse('looks.say', 'copper_looks_say', ['MESSAGE']);
    addReverse('looks.say_for_seconds', 'copper_looks_say_for', ['MESSAGE', 'SECS']);
    addReverse('looks.think', 'copper_looks_think', ['MESSAGE']);
    addReverse('looks.think_for_seconds', 'copper_looks_think_for', ['MESSAGE', 'SECS']);
    addReverse('looks.show', 'copper_looks_show', []);
    addReverse('looks.hide', 'copper_looks_hide', []);
    addReverse('looks.switch_costume', 'copper_looks_switch_costume', ['COSTUME']);
    addReverse('looks.next_costume', 'copper_looks_next_costume', []);
    addReverse('looks.switch_backdrop', 'copper_looks_switch_backdrop', ['BACKDROP']);
    addReverse('looks.next_backdrop', 'copper_looks_next_backdrop', []);
    addReverse('looks.set_size', 'copper_looks_set_size', ['SIZE']);
    addReverse('looks.change_size_by', 'copper_looks_change_size', ['CHANGE']);
    addReverse('looks.set_effect', 'copper_looks_set_effect', ['VALUE'], {fields: ['EFFECT']});
    addReverse('looks.change_effect_by', 'copper_looks_change_effect', ['CHANGE'], {fields: ['EFFECT']});
    addReverse('looks.clear_effects', 'copper_looks_clear_effects', []);
    addReverse('looks.go_to_layer', 'copper_looks_layer', [], {fields: ['FRONT_BACK']});
    addReverse('looks.change_layer_by', 'copper_looks_layer_by', ['NUM', 'FORWARD_BACKWARD']);
    addReverse('looks.costume_info', 'copper_looks_costume_info', [], {reporter: true, fields: ['NUMBER_NAME']});
    addReverse('looks.size', 'copper_looks_size', [], {reporter: true});
    addReverse('sensing.key_pressed', 'copper_sense_key', ['KEY_OPTION'], {reporter: true});
    addReverse('sensing.timer', 'copper_sense_timer', [], {reporter: true});
    addReverse('sensing.reset_timer', 'copper_sense_reset_timer', []);
};
setupReverse();

/** opcode → 可读 Copper 调用名（例如 copper_motion_move → motion.move_steps）。 */
const OPCODE_TO_CALL: Record<string, string> = {};
for (const [name, spec] of Object.entries(CALL_REVERSE)) {
    if (!OPCODE_TO_CALL[spec.opcode]) { OPCODE_TO_CALL[spec.opcode] = name; }
}

const procDisplayName = (proccode: string): string => {
    const stripped = proccode.replace(/%[snbc]/g, ' ').trim().replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_]/gu, '_');
    return stripped || 'procedure';
};

/* ───────────────────────── 读取工作区里的变量 / 函数 / 积木 ───────────────────────── */

export const collectVariables = (target: any, stage: any): VarInfo[] => {
    const map = new Map<string, VarInfo>();
    const eat = (vars: any) => {
        if (!vars) { return; }
        const entries: Iterable<[string, any]> = vars instanceof Map ? vars.entries() : Object.entries(vars);
        for (const [id, v] of entries) {
            if (!id || !v || v.type === 'broadcast_msg') { continue; }
            const existing = map.get(id);
            const isList = v.type === 'list' || existing?.isList === true;
            const name = String(v.name ?? existing?.name ?? id);
            map.set(id, {id, name, isList});
        }
    };
    eat(stage?.variables);
    eat(target?.variables);
    const blocks: Record<string, VmBlock> = target?.blocks?._blocks ?? {};
    for (const b of Object.values(blocks)) {
        if (!b?.fields) { continue; }
        for (const fname of ['VARIABLE', 'LIST']) {
            const f = b.fields[fname];
            if (f?.id) {
                const id = String(f.id);
                const existing = map.get(id);
                map.set(id, {
                    id,
                    name: String(f.value ?? existing?.name ?? id),
                    isList: fname === 'LIST' || existing?.isList === true || b.opcode.startsWith('data_list')
                });
            }
        }
    }
    return [...map.values()];
};

export const collectProcedures = (blocks: Record<string, VmBlock>): ProcInfo[] => {
    const list: ProcInfo[] = [];
    const seen = new Set<string>();
    for (const b of Object.values(blocks)) {
        if (!b || b.opcode !== 'procedures_prototype' || !b.mutation) { continue; }
        const m = b.mutation;
        const proccode = String(m.proccode ?? '');
        if (!proccode || seen.has(proccode)) { continue; }
        seen.add(proccode);
        let argIds: string[] = [];
        let argNames: string[] = [];
        try { argIds = JSON.parse(String(m.argumentids ?? '[]')); } catch { /* ignore */ }
        try { argNames = JSON.parse(String(m.argumentnames ?? '[]')); } catch { /* ignore */ }
        const argTypes = [...proccode.matchAll(/%([snbc])/g)].map(x => x[1] as 's' | 'n' | 'b' | 'c');
        const isReporter = m.isreporter === true || m.isreporter === 'true';
        const returnType = String(m.returntype ?? (isReporter ? 'string' : 'none'));
        list.push({
            proccode,
            display: procDisplayName(proccode),
            argIds,
            argNames: argIds.map((_, i) => argNames[i] ?? `arg${i + 1}`),
            argTypes: argIds.map((_, i) => argTypes[i] ?? 's'),
            returnType,
            isGlobal: m.isglobal === true || m.isglobal === 'true'
        });
    }
    return list;
};

/* ───────────────────────── 积木 → 可读 Copper 源码 ───────────────────────── */

export const projectTarget = (target: any, stage?: any): ProjectionResult => {
    const blocks: Record<string, VmBlock> = target?.blocks?._blocks ?? {};
    const vars = collectVariables(target, stage);
    const varById = new Map(vars.map(v => [v.id, v]));
    const procs = collectProcedures(blocks);
    const procByCode = new Map(procs.map(p => [p.proccode, p]));
    const unsupported: string[] = [];
    const used = new Set<string>();

    const varName = (block: VmBlock, field: string): string => {
        const f = block.fields?.[field];
        if (!f) { return field === 'LIST' ? 'list' : 'variable'; }
        return String(f.value ?? varById.get(String(f.id ?? ''))?.name ?? f.id ?? 'variable');
    };
    const field = (block: VmBlock, name: string, fallback = ''): string => {
        const f = block.fields?.[name];
        return f?.value !== undefined && f?.value !== null ? String(f.value) : fallback;
    };
    const q = (s: unknown): string => JSON.stringify(String(s ?? ''));

    /** 表达式打印器：返回 { text, prec } */
    interface Printed { text: string; prec: number }
    const PREC = {or: 1, and: 2, cmp: 3, add: 4, mul: 5, unary: 6, postfix: 7, atom: 8};
    const wrap = (p: Printed, min: number): string => p.prec < min ? `(${p.text})` : p.text;
    const atom = (text: string): Printed => ({text, prec: PREC.atom});
    const binary = (op: string, prec: number, l: Printed, r: Printed): Printed => ({
        text: `${wrap(l, prec)} ${op} ${wrap(r, prec + (op === '-' || op === '/' || op === '%' ? 1 : 0))}`,
        prec
    });
    const callText = (callee: string, args: Array<Printed | null>): Printed => ({
        text: `${callee}(${args.map(a => a ? a.text : '""').join(', ')})`,
        prec: PREC.postfix
    });

    const inputBlock = (block: VmBlock, name: string): VmBlock | null => {
        const inp = block.inputs?.[name];
        if (!inp) { return null; }
        return blocks[inp.block ?? inp.shadow ?? ''] ?? null;
    };

    const numText = (v: unknown): string => {
        const x = Number(v);
        if (!Number.isFinite(x)) { return '0'; }
        return Object.is(x, -0) ? '0' : String(x);
    };

    const expr = (id: string | null | undefined, depth = 0): Printed => {
        if (!id || depth > 80) { return atom('""'); }
        const b = blocks[id];
        if (!b) { return atom('""'); }
        used.add(b.id);
        const op = b.opcode;
        // 影子菜单：取第一个字段当字符串
        if (b.shadow && !['math_number', 'math_integer', 'math_whole_number', 'math_positive_number',
            'math_angle', 'math_negative_number', 'text'].includes(op) && !op.startsWith('math_')) {
            const first = b.fields ? Object.values(b.fields)[0] : undefined;
            return atom(q(first?.value ?? ''));
        }
        switch (op) {
        case 'math_number':
        case 'math_integer':
        case 'math_whole_number':
        case 'math_positive_number':
        case 'math_angle':
        case 'math_negative_number':
            return atom(numText(field(b, 'NUM', '0')));
        case 'text':
            return atom(q(field(b, 'TEXT', '')));
        case 'data_variable':
        case 'copper_var':
            return atom(varName(b, 'VARIABLE'));
        case 'data_listcontents':
        case 'copper_list':
            return atom(varName(b, 'LIST'));
        case 'argument_reporter_string_number':
        case 'argument_reporter_boolean':
            return atom(field(b, 'VALUE', 'arg'));
        case 'copper_param':
            return atom(field(b, 'NAME', 'arg'));
        // 运算
        case 'operator_add':
        case 'copper_add':
            return binary('+', PREC.add, expr(inputBlock(b, 'NUM1')?.id, depth + 1), expr(inputBlock(b, 'NUM2')?.id, depth + 1));
        case 'operator_subtract':
        case 'copper_subtract':
            return binary('-', PREC.add, expr(inputBlock(b, 'NUM1')?.id, depth + 1), expr(inputBlock(b, 'NUM2')?.id, depth + 1));
        case 'operator_multiply':
        case 'copper_multiply':
            return binary('*', PREC.mul, expr(inputBlock(b, 'NUM1')?.id, depth + 1), expr(inputBlock(b, 'NUM2')?.id, depth + 1));
        case 'operator_divide':
        case 'copper_divide':
            return binary('/', PREC.mul, expr(inputBlock(b, 'NUM1')?.id, depth + 1), expr(inputBlock(b, 'NUM2')?.id, depth + 1));
        case 'operator_mod':
        case 'operator_modulus':
        case 'copper_mod':
            return binary('%', PREC.mul, expr(inputBlock(b, 'NUM1')?.id, depth + 1), expr(inputBlock(b, 'NUM2')?.id, depth + 1));
        case 'operator_round':
        case 'copper_round':
            return callText('round', [expr(inputBlock(b, 'NUM')?.id, depth + 1)]);
        case 'copper_mathop': {
            const which = field(b, 'OPERATOR', 'abs');
            const x = expr(inputBlock(b, 'NUM')?.id, depth + 1);
            const mapped: Record<string, string> = {
                abs: 'abs', floor: 'floor', ceiling: 'ceil', sqrt: 'sqrt', sin: 'sin', cos: 'cos',
                tan: 'tan', asin: 'asin', acos: 'acos', atan: 'atan', ln: 'log', log: 'log10',
                'e ^': 'exp', '10 ^': 'pow10'
            };
            return callText(mapped[which] ?? 'abs', [x]);
        }
        case 'copper_pow':
            return callText('pow', [expr(inputBlock(b, 'A')?.id, depth + 1), expr(inputBlock(b, 'B')?.id, depth + 1)]);
        case 'copper_sqrt':
            return callText('sqrt', [expr(inputBlock(b, 'VALUE')?.id, depth + 1)]);
        case 'copper_abs':
            return callText('abs', [expr(inputBlock(b, 'VALUE')?.id, depth + 1)]);
        case 'copper_floor':
            return callText('floor', [expr(inputBlock(b, 'VALUE')?.id, depth + 1)]);
        case 'copper_ceil':
            return callText('ceil', [expr(inputBlock(b, 'VALUE')?.id, depth + 1)]);
        case 'copper_atan2':
            return callText('atan2', [expr(inputBlock(b, 'Y')?.id, depth + 1), expr(inputBlock(b, 'X')?.id, depth + 1)]);
        case 'copper_log':
            return callText('log', [expr(inputBlock(b, 'VALUE')?.id, depth + 1)]);
        case 'copper_pi':
            return atom('PI');
        case 'copper_min':
            return callText('min', [expr(inputBlock(b, 'A')?.id, depth + 1), expr(inputBlock(b, 'B')?.id, depth + 1)]);
        case 'copper_max':
            return callText('max', [expr(inputBlock(b, 'A')?.id, depth + 1), expr(inputBlock(b, 'B')?.id, depth + 1)]);
        case 'copper_random':
            return callText('random.rand', [expr(inputBlock(b, 'FROM')?.id, depth + 1), expr(inputBlock(b, 'TO')?.id, depth + 1)]);
        case 'operator_random':
            return callText('random.rand', [expr(inputBlock(b, 'FROM')?.id, depth + 1), expr(inputBlock(b, 'TO')?.id, depth + 1)]);
        case 'operator_gt':
        case 'copper_gt':
            return binary('>', PREC.cmp, expr(inputBlock(b, 'OPERAND1')?.id, depth + 1), expr(inputBlock(b, 'OPERAND2')?.id, depth + 1));
        case 'operator_lt':
        case 'copper_lt':
            return binary('<', PREC.cmp, expr(inputBlock(b, 'OPERAND1')?.id, depth + 1), expr(inputBlock(b, 'OPERAND2')?.id, depth + 1));
        case 'operator_equals':
        case 'copper_equals':
            return binary('==', PREC.cmp, expr(inputBlock(b, 'OPERAND1')?.id, depth + 1), expr(inputBlock(b, 'OPERAND2')?.id, depth + 1));
        case 'operator_and':
        case 'copper_and':
            return binary('&&', PREC.and, expr(inputBlock(b, 'OPERAND1')?.id, depth + 1), expr(inputBlock(b, 'OPERAND2')?.id, depth + 1));
        case 'operator_or':
        case 'copper_or':
            return binary('||', PREC.or, expr(inputBlock(b, 'OPERAND1')?.id, depth + 1), expr(inputBlock(b, 'OPERAND2')?.id, depth + 1));
        case 'operator_not':
        case 'copper_not': {
            const x = expr(inputBlock(b, 'OPERAND')?.id, depth + 1);
            return {text: `!${wrap(x, PREC.unary)}`, prec: PREC.unary};
        }
        case 'operator_join':
        case 'copper_join':
            return callText('join', [expr(inputBlock(b, 'STRING1')?.id, depth + 1), expr(inputBlock(b, 'STRING2')?.id, depth + 1)]);
        case 'operator_letter_of':
        case 'copper_letter_of':
            return callText('char', [expr(inputBlock(b, 'STRING')?.id, depth + 1), expr(inputBlock(b, 'LETTER')?.id, depth + 1)]);
        case 'operator_length':
        case 'copper_length':
            return callText('len', [expr(inputBlock(b, 'STRING')?.id, depth + 1)]);
        case 'operator_contains':
        case 'copper_contains':
            return callText('contain', [expr(inputBlock(b, 'STRING1')?.id, depth + 1), expr(inputBlock(b, 'STRING2')?.id, depth + 1)]);
        // 文本方法
        case 'copper_starts_with':
            return methodCallText(expr(inputBlock(b, 'STRING1')?.id, depth + 1), 'starts_with', [expr(inputBlock(b, 'STRING2')?.id, depth + 1)]);
        case 'copper_ends_with':
            return methodCallText(expr(inputBlock(b, 'STRING1')?.id, depth + 1), 'ends_with', [expr(inputBlock(b, 'STRING2')?.id, depth + 1)]);
        case 'copper_replace':
            return methodCallText(expr(inputBlock(b, 'STRING1')?.id, depth + 1), 'replace',
                [expr(inputBlock(b, 'STRING2')?.id, depth + 1), expr(inputBlock(b, 'STRING3')?.id, depth + 1)]);
        case 'copper_str_repeat':
            return methodCallText(expr(inputBlock(b, 'VALUE')?.id, depth + 1), 'repeat', [expr(inputBlock(b, 'TIMES')?.id, depth + 1)]);
        case 'copper_str_chars':
            return methodCallText(expr(inputBlock(b, 'VALUE')?.id, depth + 1), 'chars', []);
        case 'copper_text_to_int':
            return methodCallText(expr(inputBlock(b, 'VALUE')?.id, depth + 1), 'to_int', []);
        case 'copper_text_to_float':
            return methodCallText(expr(inputBlock(b, 'VALUE')?.id, depth + 1), 'to_float', []);
        case 'copper_str_upper':
            return methodCallText(expr(inputBlock(b, 'VALUE')?.id, depth + 1), 'upper', []);
        case 'copper_str_lower':
            return methodCallText(expr(inputBlock(b, 'VALUE')?.id, depth + 1), 'lower', []);
        case 'copper_str_trim':
            return methodCallText(expr(inputBlock(b, 'VALUE')?.id, depth + 1), 'trim', []);
        case 'copper_str_split':
            return methodCallText(expr(inputBlock(b, 'VALUE')?.id, depth + 1), 'split', [expr(inputBlock(b, 'SEP')?.id, depth + 1)]);
        case 'copper_str_indexof':
            return callText('indexof', [expr(inputBlock(b, 'VALUE')?.id, depth + 1), expr(inputBlock(b, 'NEEDLE')?.id, depth + 1)]);
        case 'copper_str_substr':
            return callText('substr', [expr(inputBlock(b, 'VALUE')?.id, depth + 1),
                expr(inputBlock(b, 'START')?.id, depth + 1), expr(inputBlock(b, 'LEN')?.id, depth + 1)]);
        // 类型
        case 'copper_type_of':
            return callText('type', [expr(inputBlock(b, 'VALUE')?.id, depth + 1)]);
        case 'copper_to_int':
            return callText('int', [expr(inputBlock(b, 'VALUE')?.id, depth + 1)]);
        case 'copper_to_float':
            return callText('float', [expr(inputBlock(b, 'VALUE')?.id, depth + 1)]);
        case 'copper_to_str':
            return callText('str', [expr(inputBlock(b, 'VALUE')?.id, depth + 1)]);
        case 'copper_to_bool':
            return callText('bool', [expr(inputBlock(b, 'VALUE')?.id, depth + 1)]);
        // 字典
        case 'copper_dict_new':
            return atom('{}');
        case 'copper_dict_get':
            return {text: `${wrap(expr(inputBlock(b, 'DICT')?.id, depth + 1), PREC.postfix)}.get(${expr(inputBlock(b, 'KEY')?.id, depth + 1).text}, null)`, prec: PREC.postfix};
        case 'copper_dict_has':
            return methodCallText(expr(inputBlock(b, 'DICT')?.id, depth + 1), 'has', [expr(inputBlock(b, 'KEY')?.id, depth + 1)]);
        case 'copper_dict_keys':
            return methodCallText(expr(inputBlock(b, 'DICT')?.id, depth + 1), 'keys', []);
        case 'copper_dict_values':
            return methodCallText(expr(inputBlock(b, 'DICT')?.id, depth + 1), 'values', []);
        case 'copper_dict_len':
            return callText('len', [expr(inputBlock(b, 'DICT')?.id, depth + 1)]);
        // 列表值
        case 'copper_range':
            return callText('range', [expr(inputBlock(b, 'FROM')?.id, depth + 1), expr(inputBlock(b, 'TO')?.id, depth + 1)]);
        case 'copper_list_len':
            return callText('len', [expr(inputBlock(b, 'LIST')?.id, depth + 1)]);
        case 'copper_list_length':
            return callText('len', [expr(inputBlock(b, 'LIST')?.id, depth + 1)]);
        case 'copper_list_sum':
            return methodCallText(expr(inputBlock(b, 'LIST')?.id, depth + 1), 'sum', []);
        case 'copper_list_join':
            return methodCallText(expr(inputBlock(b, 'LIST')?.id, depth + 1), 'join', [expr(inputBlock(b, 'SEP')?.id, depth + 1)]);
        case 'copper_list_first':
            return {text: `${wrap(expr(inputBlock(b, 'LIST')?.id, depth + 1), PREC.postfix)}[0]`, prec: PREC.postfix};
        case 'copper_list_item':
            return {text: `${wrap(expr(inputBlock(b, 'LIST')?.id, depth + 1), PREC.postfix)}[${expr(inputBlock(b, 'INDEX')?.id, depth + 1).text}]`, prec: PREC.postfix};
        case 'copper_list_slice':
            return methodCallText(expr(inputBlock(b, 'LIST')?.id, depth + 1), 'slice',
                [expr(inputBlock(b, 'START')?.id, depth + 1), expr(inputBlock(b, 'END')?.id, depth + 1)]);
        case 'copper_list_contains2':
            return methodCallText(expr(inputBlock(b, 'LIST')?.id, depth + 1), 'contains', [expr(inputBlock(b, 'ITEM')?.id, depth + 1)]);
        case 'copper_list_indexof':
            return methodCallText(expr(inputBlock(b, 'LIST')?.id, depth + 1), 'index_of', [expr(inputBlock(b, 'ITEM')?.id, depth + 1)]);
        case 'copper_list_get':
            return {text: `${wrap(expr(inputBlock(b, 'LIST')?.id, depth + 1), PREC.postfix)}[${indexMinusOne(expr(inputBlock(b, 'INDEX')?.id, depth + 1))}]`, prec: PREC.postfix};
        case 'copper_list_has':
            return methodCallText(expr(inputBlock(b, 'LIST')?.id, depth + 1), 'contains', [expr(inputBlock(b, 'ITEM')?.id, depth + 1)]);
        case 'copper_list_index':
            return binary('+', PREC.add, methodCallText(expr(inputBlock(b, 'LIST')?.id, depth + 1), 'index_of', [expr(inputBlock(b, 'ITEM')?.id, depth + 1)]), atom('1'));
        case 'copper_list_count':
            return methodCallText(expr(inputBlock(b, 'LIST')?.id, depth + 1), 'count', [expr(inputBlock(b, 'ITEM')?.id, depth + 1)]);
        // Scratch 数据积木（1 基下标 → Copper 0 基下标）
        case 'data_itemoflist':
            return {text: `${wrap(atom(varName(b, 'LIST')), PREC.postfix)}[${indexMinusOne(expr(inputBlock(b, 'INDEX')?.id, depth + 1))}]`, prec: PREC.postfix};
        case 'data_itemnumoflist':
            return binary('+', PREC.add, methodCallText(atom(varName(b, 'LIST')), 'index_of', [expr(inputBlock(b, 'ITEM')?.id, depth + 1)]), atom('1'));
        case 'data_lengthoflist':
            return callText('len', [atom(varName(b, 'LIST'))]);
        case 'data_listcontainsitem':
            return methodCallText(atom(varName(b, 'LIST')), 'contains', [expr(inputBlock(b, 'ITEM')?.id, depth + 1)]);
        case 'data_itemcountinlist':
            return methodCallText(atom(varName(b, 'LIST')), 'count', [expr(inputBlock(b, 'ITEM')?.id, depth + 1)]);
        // 动作 / 外观 / 侦测 报告积木
        case 'motion_xposition':
        case 'copper_motion_x':
            return callText('motion.x_position', []);
        case 'motion_yposition':
        case 'copper_motion_y':
            return callText('motion.y_position', []);
        case 'motion_direction':
        case 'copper_motion_direction':
            return callText('motion.direction', []);
        case 'looks_size':
        case 'copper_looks_size':
            return callText('looks.size', []);
        case 'looks_costumenumbername':
        case 'copper_looks_costume_info': {
            const v = field(b, 'NUMBER_NAME', 'number');
            return callText('looks.costume_info', [atom(q(v === 'name' || v.includes('名') ? 'name' : 'number'))]);
        }
        case 'sensing_timer':
        case 'copper_sense_timer':
            return callText('sensing.timer', []);
        case 'sensing_answer':
            return callText('sensing.answer', []);
        case 'sensing_keypressed':
        case 'copper_sense_key':
            return callText('sensing.key_pressed', [expr(inputBlock(b, 'KEY_OPTION')?.id, depth + 1)]);
        // 类 / 对象
        case 'copper_self':
            return atom('self');
        case 'copper_self_get':
            return {text: `self.${field(b, 'FIELD', 'field')}`, prec: PREC.postfix};
        case 'copper_field_get':
            return {text: `${wrap(expr(inputBlock(b, 'OBJECT')?.id, depth + 1), PREC.postfix)}.${field(b, 'FIELD', 'field')}`, prec: PREC.postfix};
        case 'copper_class_new': {
            const args = ['ARG1', 'ARG2', 'ARG3'].map(a => b.inputs?.[a] ? expr(inputBlock(b, a)?.id, depth + 1) : null).filter((x): x is Printed => x !== null);
            return callText(`new ${field(b, 'CLASS', 'Role')}`, args);
        }
        case 'copper_method_call': {
            const args = ['ARG1', 'ARG2', 'ARG3'].map(a => b.inputs?.[a] ? expr(inputBlock(b, a)?.id, depth + 1) : null).filter((x): x is Printed => x !== null);
            return methodCallText(expr(inputBlock(b, 'OBJECT')?.id, depth + 1), field(b, 'METHOD', 'method'), args);
        }
        case 'copper_self_call': {
            const args = ['ARG1', 'ARG2', 'ARG3'].map(a => b.inputs?.[a] ? expr(inputBlock(b, a)?.id, depth + 1) : null).filter((x): x is Printed => x !== null);
            return methodCallText(atom('self'), field(b, 'METHOD', 'method'), args);
        }
        // 指针 / 对象字典
        case 'copper_ptr_alloc':
            return callText('ptr.new', [expr(inputBlock(b, 'VALUE')?.id, depth + 1)]);
        case 'copper_ptr_get':
            return callText('ptr.read', [expr(inputBlock(b, 'PTR')?.id, depth + 1)]);
        case 'copper_ptr_offset':
            return binary('+', PREC.add, expr(inputBlock(b, 'PTR')?.id, depth + 1), expr(inputBlock(b, 'OFFSET')?.id, depth + 1));
        case 'copper_obj_new':
            return callText('object.new', [expr(inputBlock(b, 'CLASS')?.id, depth + 1)]);
        case 'copper_obj_get':
            return callText('object.get', [expr(inputBlock(b, 'OBJECT')?.id, depth + 1), expr(inputBlock(b, 'FIELD')?.id, depth + 1)]);
        case 'copper_obj_class':
            return callText('object.class', [expr(inputBlock(b, 'OBJECT')?.id, depth + 1)]);
        case 'copper_obj_fields':
            return callText('object.fields', [expr(inputBlock(b, 'OBJECT')?.id, depth + 1)]);
        case 'copper_obj_has':
            return callText('object.has', [expr(inputBlock(b, 'OBJECT')?.id, depth + 1), expr(inputBlock(b, 'FIELD')?.id, depth + 1)]);
        default: {
            // 自制积木调用
            if (op === 'procedures_call' || op === 'procedures_call_with_return') {
                const code = String(b.mutation?.proccode ?? '');
                let argIds: string[] = [];
                try { argIds = JSON.parse(String(b.mutation?.argumentids ?? '[]')); } catch { /* ignore */ }
                const info = procByCode.get(code);
                const display = info?.display ?? procDisplayName(code);
                const args = argIds.map(aid => expr(inputBlock(b, aid)?.id, depth + 1));
                return callText(display, args);
            }
            // 标准库：本来就是 Copper 的原生调用，原样写出
            const std = STDLIB_BY_TYPE[op];
            if (std) {
                const count = (std.args ?? []).length;
                const args = Array.from({length: count}, (_, i) => expr(inputBlock(b, `ARG${i + 1}`)?.id, depth + 1));
                return callText(`${std.ns}.${std.fn}`, args);
            }
            unsupported.push(op);
            return atom(`/* 未支持 ${op} */ 0`).text ? atom('0') : atom('0');
        }
        }
    };

    function methodCallText(recv: Printed, method: string, args: Printed[]): Printed {
        return {text: `${wrap(recv, PREC.postfix)}.${method}(${args.map(a => a.text).join(', ')})`, prec: PREC.postfix};
    }
    function indexMinusOne(idx: Printed): string {
        const m = /^(\d+)$/.exec(idx.text);
        if (m) { return String(Math.max(0, Number(m[1]) - 1)); }
        return `${wrap(idx, PREC.add)} - 1`;
    }

    const exprText = (block: VmBlock, name: string): string => expr(inputBlock(block, name)?.id).text;

    /** 打印一叠语句；返回行数组。 */
    const emitStack = (startId: string | null | undefined, depth: number, out: string[]): void => {
        const ind = '    '.repeat(depth);
        let id = startId ?? null;
        let guard = 0;
        while (id && guard++ < 5000) {
            const b = blocks[id];
            if (!b) { break; }
            used.add(b.id);
            const op = b.opcode;
            switch (op) {
            case 'copper_comment': {
                const text = field(b, 'TEXT', '').replace(/\*\//g, '').replace(/\s+/g, ' ').trim();
                out.push(`${ind}/* ${text}`);
                break;
            }
            case 'copper_if':
            case 'copper_if_else':
            case 'control_if':
            case 'control_if_else': {
                const raw = Number(b.mutation?.elif ?? 0);
                let count = Number.isFinite(raw) && raw >= 0 ? raw + 1 : 1;
                if (!b.mutation?.elif) {
                    while (count < 65 && (b.inputs?.[`CONDITION${count + 1}`] || b.inputs?.[`SUBSTACK${count + 2}`])) { count++; }
                }
                const hasElse = String(b.mutation?.else ?? '') === 'true' ||
                    !!b.inputs?.SUBSTACK2 || op === 'control_if_else' || op === 'copper_if_else' || count > 1;
                const condName = (i: number) => i <= 1 ? 'CONDITION' : `CONDITION${i}`;
                const branchName = (i: number) => i <= 1 ? 'SUBSTACK' : `SUBSTACK${i + 1}`;
                for (let i = 1; i <= count; i++) {
                    out.push(`${ind}${i === 1 ? 'if' : 'elif'} (${exprText(b, condName(i))})`);
                    emitStack(inputBlock(b, branchName(i))?.id ?? null, depth + 1, out);
                }
                if (hasElse) {
                    out.push(`${ind}else`);
                    emitStack(inputBlock(b, 'SUBSTACK2')?.id ?? null, depth + 1, out);
                }
                break;
            }
            case 'copper_while':
            case 'control_while': {
                out.push(`${ind}while (${exprText(b, 'CONDITION')})`);
                emitStack(inputBlock(b, 'SUBSTACK')?.id ?? null, depth + 1, out);
                break;
            }
            case 'copper_until':
            case 'control_repeat_until': {
                out.push(`${ind}while (!(${exprText(b, 'CONDITION')}))`);
                emitStack(inputBlock(b, 'SUBSTACK')?.id ?? null, depth + 1, out);
                break;
            }
            case 'copper_repeat':
            case 'control_repeat': {
                out.push(`${ind}repeat (${exprText(b, 'TIMES')})`);
                emitStack(inputBlock(b, 'SUBSTACK')?.id ?? null, depth + 1, out);
                break;
            }
            case 'copper_forever':
            case 'control_forever': {
                out.push(`${ind}forever`);
                emitStack(inputBlock(b, 'SUBSTACK')?.id ?? null, depth + 1, out);
                break;
            }
            case 'copper_for': {
                const v = varName(b, 'VARIABLE');
                const from = exprText(b, 'FROM');
                const to = exprText(b, 'TO');
                const step = exprText(b, 'STEP');
                out.push(`${ind}for ${v} = ${from} to ${to} step ${step}`);
                emitStack(inputBlock(b, 'SUBSTACK')?.id ?? null, depth + 1, out);
                break;
            }
            case 'copper_forin': {
                out.push(`${ind}for ${varName(b, 'VARIABLE')} in ${exprText(b, 'LIST')}`);
                emitStack(inputBlock(b, 'SUBSTACK')?.id ?? null, depth + 1, out);
                break;
            }
            case 'copper_forin_dict': {
                out.push(`${ind}for ${varName(b, 'VARIABLE')} in ${exprText(b, 'DICT')}`);
                emitStack(inputBlock(b, 'SUBSTACK')?.id ?? null, depth + 1, out);
                break;
            }
            case 'copper_wait':
            case 'control_wait': {
                out.push(`${ind}wait ${exprText(b, 'DURATION')}`);
                break;
            }
            case 'copper_wait_until':
            case 'control_wait_until': {
                out.push(`${ind}wait until (${exprText(b, 'CONDITION')})`);
                break;
            }
            case 'copper_break':
            case 'control_break':
                out.push(`${ind}break`);
                break;
            case 'copper_continue':
            case 'control_continue':
                out.push(`${ind}continue`);
                break;
            case 'copper_stop':
            case 'control_stop':
                out.push(`${ind}stop`);
                break;
            case 'copper_return': {
                out.push(`${ind}return ${exprText(b, 'VALUE')}`);
                break;
            }
            case 'copper_switch': {
                // 把 switch 糖衣写成等价的 if / elif 链，保持可读 Copper。
                const match = exprText(b, 'MATCH');
                const pairs: Array<[string, string]> = [];
                for (const [vn, dn] of [['CASE1', 'DO1'], ['CASE2', 'DO2'], ['CASE3', 'DO3']] as const) {
                    if (b.inputs?.[vn] || b.inputs?.[dn]) { pairs.push([exprText(b, vn), dn]); }
                }
                pairs.forEach(([val, dn], i) => {
                    out.push(`${ind}${i === 0 ? 'if' : 'elif'} (${match} == ${val})`);
                    emitStack(inputBlock(b, dn)?.id ?? null, depth + 1, out);
                });
                if (b.inputs?.ELSE) {
                    if (!pairs.length) { out.push(`${ind}if (true)`); }
                    else { out.push(`${ind}else`); }
                    emitStack(inputBlock(b, 'ELSE')?.id ?? null, depth + 1, out);
                }
                break;
            }
            case 'procedures_call':
            case 'procedures_call_with_return': {
                const code = String(b.mutation?.proccode ?? '');
                let argIds: string[] = [];
                try { argIds = JSON.parse(String(b.mutation?.argumentids ?? '[]')); } catch { /* ignore */ }
                const info = procByCode.get(code);
                const args = argIds.map(aid => expr(inputBlock(b, aid)?.id).text);
                out.push(`${ind}${info?.display ?? procDisplayName(code)}(${args.join(', ')})`);
                break;
            }
            case 'data_setvariableto':
            case 'copper_var_set':
                out.push(`${ind}${varName(b, 'VARIABLE')} = ${exprText(b, 'VALUE')}`);
                break;
            case 'data_changevariableby':
            case 'copper_var_change':
                out.push(`${ind}${varName(b, 'VARIABLE')} += ${exprText(b, 'VALUE')}`);
                break;
            case 'data_showvariable':
            case 'copper_var_show':
                out.push(`${ind}monitor.show_variable(${q(varName(b, 'VARIABLE'))})`);
                break;
            case 'data_hidevariable':
            case 'copper_var_hide':
                out.push(`${ind}monitor.hide_variable(${q(varName(b, 'VARIABLE'))})`);
                break;
            case 'data_showlist':
            case 'copper_list_show':
                out.push(`${ind}monitor.show_list(${q(varName(b, 'LIST'))})`);
                break;
            case 'data_hidelist':
            case 'copper_list_hide':
                out.push(`${ind}monitor.hide_list(${q(varName(b, 'LIST'))})`);
                break;
            case 'data_addtolist':
            case 'copper_list_add':
                out.push(`${ind}${varName(b, 'LIST')}.push(${exprText(b, 'ITEM')})`);
                break;
            case 'data_deleteoflist':
            case 'copper_list_delete':
                out.push(`${ind}${varName(b, 'LIST')}.remove(${indexMinusOne(expr(inputBlock(b, 'INDEX')?.id))})`);
                break;
            case 'data_deletealloflist':
            case 'copper_list_clear':
                out.push(`${ind}${varName(b, 'LIST')}.clear()`);
                break;
            case 'data_insertatlist':
            case 'copper_list_insert':
                out.push(`${ind}${varName(b, 'LIST')}.insert(${indexMinusOne(expr(inputBlock(b, 'INDEX')?.id))}, ${exprText(b, 'ITEM')})`);
                break;
            case 'data_replaceitemoflist':
            case 'copper_list_replace':
                out.push(`${ind}${varName(b, 'LIST')}[${indexMinusOne(expr(inputBlock(b, 'INDEX')?.id))}] = ${exprText(b, 'ITEM')}`);
                break;
            case 'copper_dict_set':
                out.push(`${ind}${exprText(b, 'DICT')}[${exprText(b, 'KEY')}] = ${exprText(b, 'VALUE')}`);
                break;
            case 'copper_dict_delete':
                out.push(`${ind}${wrap(expr(inputBlock(b, 'DICT')?.id), PREC.postfix)}.remove(${exprText(b, 'KEY')})`);
                break;
            case 'copper_self_set':
                out.push(`${ind}self.${field(b, 'FIELD', 'field')} = ${exprText(b, 'VALUE')}`);
                break;
            case 'copper_field_set':
                out.push(`${ind}${wrap(expr(inputBlock(b, 'OBJECT')?.id), PREC.postfix)}.${field(b, 'FIELD', 'field')} = ${exprText(b, 'VALUE')}`);
                break;
            case 'copper_ptr_set':
                out.push(`${ind}ptr.write(${exprText(b, 'PTR')}, ${exprText(b, 'VALUE')})`);
                break;
            case 'copper_ptr_free':
                out.push(`${ind}ptr.free(${exprText(b, 'PTR')})`);
                break;
            case 'copper_obj_set':
                out.push(`${ind}object.set(${exprText(b, 'OBJECT')}, ${exprText(b, 'FIELD')}, ${exprText(b, 'VALUE')})`);
                break;
            case 'copper_obj_delete':
                out.push(`${ind}object.delete(${exprText(b, 'OBJECT')}, ${exprText(b, 'FIELD')})`);
                break;
            case 'copper_super': {
                const args = ['ARG1', 'ARG2', 'ARG3'].filter(a => b.inputs?.[a]).map(a => exprText(b, a));
                out.push(`${ind}super(${args.join(', ')})`);
                break;
            }
            default: {
                const std = STDLIB_BY_TYPE[op];
                if (std) {
                    const count = (std.args ?? []).length;
                    const args = Array.from({length: count}, (_, i) => exprText(b, `ARG${i + 1}`));
                    out.push(`${ind}${std.ns}.${std.fn}(${args.join(', ')})`);
                } else if (OPCODE_TO_CALL[op]) {
                    out.push(`${ind}${printCall(b, OPCODE_TO_CALL[op])}`);
                } else {
                    if (!unsupported.includes(op)) { unsupported.push(op); }
                    out.push(`${ind}/* 未支持积木 ${op} */`);
                }
                break;
            }
            }
            // 打印完当前积木后继续 next
            id = b.next ?? null;
        }
    };

    /** 把一个积木打印成 `分类.完整词(参数…)` 形式（参数里的字段菜单写成字符串）。 */
    const printCall = (b: VmBlock, callName: string): string => {
        const spec = CALL_REVERSE[callName];
        const argOf = (name: string): string => exprText(b, name);
        if (callName === 'looks.costume_info') {
            return `looks.costume_info(${q(field(b, 'NUMBER_NAME', 'number'))})`;
        }
        if (callName === 'event.broadcast' || callName === 'event.broadcast_and_wait') {
            const menu = inputBlock(b, 'BROADCAST_INPUT');
            const msg = menu ? field(menu, 'BROADCAST_OPTION', '') : '';
            return `${callName}(${q(msg)})`;
        }
        if (callName === 'looks.set_effect' || callName === 'looks.change_effect_by') {
            const inp = callName === 'looks.set_effect' ? 'VALUE' : 'CHANGE';
            return `${callName}(${q(field(b, 'EFFECT', 'COLOR'))}, ${argOf(inp)})`;
        }
        if (callName === 'looks.go_to_layer') {
            return `looks.go_to_layer(${q(field(b, 'FRONT_BACK', 'front'))})`;
        }
        if (callName === 'looks.change_layer_by') {
            return `looks.change_layer_by(${argOf('NUM')}, ${q(field(b, 'FORWARD_BACKWARD', 'forward'))})`;
        }
        if (!spec) { return `/* 未支持积木 ${b.opcode} */`; }
        const fields = (spec.fields ?? []).map(f => q(field(b, f, '')));
        const inputs = spec.inputs.map(inp => argOf(inp));
        return `${callName}(${[...fields, ...inputs].join(', ')})`;
    };
    /** 导入作品里可能残留的旧 Scratch opcode → 新可读调用名。 */
    const LEGACY_OPCODE_CALL: Record<string, string> = {
        motion_movesteps: 'motion.move_steps', motion_turnright: 'motion.turn_right', motion_turnleft: 'motion.turn_left',
        motion_pointindirection: 'motion.point_in_direction', motion_pointtowards: 'motion.point_towards',
        motion_gotoxy: 'motion.go_to_xy', motion_goto: 'motion.go_to', motion_glideto: 'motion.glide_to',
        motion_glidesecstoxy: 'motion.glide_to_xy', motion_setx: 'motion.set_x', motion_changexby: 'motion.change_x_by',
        motion_sety: 'motion.set_y', motion_changeyby: 'motion.change_y_by', motion_ifonedgebounce: 'motion.if_on_edge_bounce',
        motion_setrotationstyle: 'motion.set_rotation_style',
        looks_say: 'looks.say', looks_sayforsecs: 'looks.say_for_seconds', looks_think: 'looks.think',
        looks_thinkforsecs: 'looks.think_for_seconds', looks_show: 'looks.show', looks_hide: 'looks.hide',
        looks_switchcostumeto: 'looks.switch_costume', looks_nextcostume: 'looks.next_costume',
        looks_switchbackdropto: 'looks.switch_backdrop', looks_nextbackdrop: 'looks.next_backdrop',
        looks_setsizeto: 'looks.set_size', looks_changesizeby: 'looks.change_size_by',
        looks_seteffectto: 'looks.set_effect', looks_changeeffectby: 'looks.change_effect_by',
        looks_cleargraphiceffects: 'looks.clear_effects', looks_gotofrontback: 'looks.go_to_layer',
        looks_goforwardbackwardlayers: 'looks.change_layer_by', sensing_resettimer: 'sensing.reset_timer'
    };
    for (const [op, name] of Object.entries(LEGACY_OPCODE_CALL)) {
        if (!OPCODE_TO_CALL[op]) { OPCODE_TO_CALL[op] = name; }
    }

    /** 顶部脚本（按工作区位置排）。 */
    const roots = Object.values(blocks)
        .filter(b => b && b.topLevel && !b.shadow && !b.parent && !b.opcode.endsWith('_shadow'))
        .sort((a, b) => {
            const ay = Number(a.y ?? 0), by = Number(b.y ?? 0);
            if (ay !== by) { return ay - by; }
            const ax = Number(a.x ?? 0), bx = Number(b.x ?? 0);
            if (ax !== bx) { return ax - bx; }
            return String(a.id).localeCompare(String(b.id));
        });

    const out: string[] = [];
    // 变量声明：Copper 的 int / float / str / list（类型只用于展示，积木运行时仍是真实的动态值）
    if (vars.length) {
        for (const v of vars) {
            if (v.isList) {
                out.push(`list ${v.name} = []`);
            } else {
                out.push(`int ${v.name} = 0`);
            }
        }
        out.push('');
    }

    const funcsToPrint = new Map<string, VmBlock>();
    const classToPrint = new Map<string, VmBlock>();
    for (const root of roots) {
        if (root.opcode === 'procedures_definition') {
            const proto = blocks[root.inputs?.custom_block?.block ?? ''] ?? null;
            const code = String(proto?.mutation?.proccode ?? '');
            if (code && !funcsToPrint.has(code)) { funcsToPrint.set(code, root); }
        } else if (root.opcode === 'copper_class_def') {
            classToPrint.set(field(root, 'CLASS_NAME', 'Role'), root);
        } else {
            emitRoot(root, out);
            out.push('');
        }
    }
    // 函数与类统一排在脚本后面：Copper 里函数可以先调用后定义。
    for (const root of classToPrint.values()) {
        emitClass(root, out);
        out.push('');
    }
    for (const root of funcsToPrint.values()) {
        emitFunction(root, out);
        out.push('');
    }
    // 兜底：可能在函数编辑页里活着、但不在当前页顶层的函数，也一并打印（不重复）
    for (const p of procs) {
        if (funcsToPrint.has(p.proccode)) { continue; }
        // 没有定义块（调用页）不打印定义
    }

    const source = out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
    return {source: out.length ? source : '', unsupported};

    function emitRoot(root: VmBlock, targetOut: string[]): void {
        const op = root.opcode;
        // 类定义单独处理
        if (op === 'copper_class_def') { emitClass(root, targetOut); return; }
        if (op === 'procedures_definition') { emitFunction(root, targetOut); return; }
        if (op === 'copper_event_when_flag' || op === 'event_whenflagclicked') {
            targetOut.push('event.when_flag_clicked()');
            emitStack(root.next ?? null, 1, targetOut);
            return;
        }
        if (op === 'copper_event_when_sprite_click' || op === 'event_whenthisspriteclicked') {
            targetOut.push('event.when_sprite_clicked()');
            emitStack(root.next ?? null, 1, targetOut);
            return;
        }
        if (op === 'copper_event_when_stage_click' || op === 'event_whenstageclicked') {
            targetOut.push('event.when_stage_clicked()');
            emitStack(root.next ?? null, 1, targetOut);
            return;
        }
        if (op === 'copper_event_when_key' || op === 'event_whenkeypressed') {
            targetOut.push(`event.when_key_pressed(${q(field(root, 'KEY_OPTION', 'space'))})`);
            emitStack(root.next ?? null, 1, targetOut);
            return;
        }
        if (op === 'copper_event_when_broadcast' || op === 'event_whenbroadcastreceived') {
            targetOut.push(`event.when_broadcast_received(${q(field(root, 'BROADCAST_OPTION', '消息'))})`);
            emitStack(root.next ?? null, 1, targetOut);
            return;
        }
        if (op === 'copper_switch') {
            emitStack(root.id, 0, targetOut);
            return;
        }
        // 没有帽子的散装语句：直接当顶层代码块
        emitStack(root.id, 0, targetOut);
    }

    function emitFunction(root: VmBlock, targetOut: string[]): void {
        const proto = blocks[root.inputs?.custom_block?.block ?? ''] ?? null;
        const code = String(proto?.mutation?.proccode ?? '');
        if (!code) { return; }
        const info = procByCode.get(code);
        const display = info?.display ?? procDisplayName(code);
        const args = info?.argNames ?? [];
        targetOut.push(`function ${display}(${args.join(', ')})`);
        emitStack(root.next ?? null, 1, targetOut);
        targetOut.push('');
    }

    function emitClass(root: VmBlock, targetOut: string[]): void {
        const cls = field(root, 'CLASS_NAME', 'Role');
        const parent = field(root, 'PARENT', '').trim();
        targetOut.push(`class ${cls}${parent ? ` extends ${parent}` : ''}`);
        // 类成员：field / method 定义块；
        let memberId = root.inputs?.SUBSTACK?.block ?? null;
        let guard = 0;
        while (memberId && guard++ < 2000) {
            const m = blocks[memberId];
            if (!m) { break; }
            if (m.opcode === 'copper_class_field') {
                const val = exprText(m, 'VALUE');
                const t = /^".*"$/.test(val) ? 'str' : /^(true|false)$/.test(val) ? 'bool' : 'int';
                targetOut.push(`    ${t} ${field(m, 'FIELD', 'field')} = ${val}`);
            } else if (m.opcode === 'copper_method_def') {
                const params = field(m, 'PARAMS', '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
                targetOut.push(`    function ${field(m, 'METHOD', 'method')}(${params.join(', ')})`);
                // 方法体里 copper_param 打印成裸参数名
                emitStack(m.inputs?.SUBSTACK?.block ?? null, 2, targetOut);
            }
            memberId = m.next ?? null;
        }
    }
};

/* ───────────────────────── Copper 源码 → 积木（解析 + 生成 Blockly XML） ───────────────────────── */

type ExprNode =
    | {k: 'num'; v: number}
    | {k: 'str'; v: string}
    | {k: 'bool'; v: boolean}
    | {k: 'ident'; name: string}
    | {k: 'unary'; op: string; x: ExprNode}
    | {k: 'binary'; op: string; l: ExprNode; r: ExprNode}
    | {k: 'call'; callee: Callee; args: ExprNode[]}
    | {k: 'member'; obj: ExprNode; name: string}
    | {k: 'index'; obj: ExprNode; idx: ExprNode}
    | {k: 'array'; items: ExprNode[]}
    | {k: 'dict'; entries: Array<[ExprNode, ExprNode]>}
    | {k: 'new'; name: string; args: ExprNode[]};

type Callee =
    | {k: 'name'; name: string}
    | {k: 'member'; obj: ExprNode; name: string};

interface StmtNode {
    k: 'comment' | 'decl' | 'assign' | 'change' | 'indexAssign' | 'memberAssign' | 'expr' | 'if' | 'while' | 'repeat'
        | 'forever' | 'forRange' | 'forIn' | 'wait' | 'waitUntil' | 'return' | 'break' | 'continue' | 'stop';
    line?: number;
    text?: string;
    declType?: string;
    name?: string;
    obj?: ExprNode;
    index?: ExprNode;
    value?: ExprNode;
    op?: string;
    expr?: ExprNode;
    branches?: Array<{cond: ExprNode; body: StmtNode[]}>;
    elseBody?: StmtNode[];
    body?: StmtNode[];
    from?: ExprNode;
    to?: ExprNode;
    step?: ExprNode;
    varName?: string;
    iterable?: ExprNode;
}

interface FunctionNode {
    k: 'function';
    name: string;
    params: string[];
    body: StmtNode[];
    line?: number;
}

interface EventNode {
    k: 'event';
    name: string;
    args: ExprNode[];
    body: StmtNode[];
    line?: number;
}

interface ClassNode {
    k: 'class';
    name: string;
    parent: string;
    members: Array<{k: 'field'; name: string; value: ExprNode} | {k: 'method'; name: string; params: string[]; body: StmtNode[]}>;
    line?: number;
}

type TopNode = StmtNode | FunctionNode | EventNode | ClassNode;

class ParseError extends Error {
    line: number;
    constructor(message: string, line: number) {
        super(message);
        this.line = line;
    }
}

/* ---- 词法 ---- */
interface Token { t: 'num' | 'str' | 'id' | 'op' | 'punc'; v: string; n?: number; pos: number }

const isIdStart = (ch: string): boolean => /[\p{L}_]/u.test(ch);
const isIdPart = (ch: string): boolean => /[\p{L}\p{N}_]/u.test(ch);

const tokenize = (src: string, line: number): Token[] => {
    const tokens: Token[] = [];
    let i = 0;
    while (i < src.length) {
        const ch = src[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (ch === '"' || ch === "'") {
            const quote = ch;
            let j = i + 1;
            let val = '';
            while (j < src.length && src[j] !== quote) {
                if (src[j] === '\\') {
                    const e = src[j + 1] ?? '';
                    const map: Record<string, string> = {n: '\n', t: '\t', r: '\r', '\\': '\\', '"': '"', "'": "'", '0': '\0'};
                    if (e === 'u' && /^[0-9a-fA-F]{4}$/.test(src.slice(j + 2, j + 6))) {
                        val += String.fromCharCode(parseInt(src.slice(j + 2, j + 6), 16));
                        j += 6;
                        continue;
                    }
                    val += map[e] ?? e;
                    j += 2;
                    continue;
                }
                val += src[j++];
            }
            if (j >= src.length) { throw new ParseError('字符串没有闭合', line); }
            tokens.push({t: 'str', v: val, pos: i});
            i = j + 1;
            continue;
        }
        if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
            let j = i;
            while (j < src.length && /[0-9]/.test(src[j])) { j++; }
            if (src[j] === '.' && /[0-9]/.test(src[j + 1] ?? '')) {
                j++;
                while (j < src.length && /[0-9]/.test(src[j])) { j++; }
            }
            if ((src[j] === 'e' || src[j] === 'E') && /[+-]?\d/.test(src.slice(j + 1, j + 3))) {
                j += 2;
                while (j < src.length && /[0-9]/.test(src[j])) { j++; }
            }
            const raw = src.slice(i, j);
            tokens.push({t: 'num', v: raw, n: Number(raw), pos: i});
            i = j;
            continue;
        }
        if (isIdStart(ch)) {
            let j = i + 1;
            while (j < src.length && isIdPart(src[j])) { j++; }
            const word = src.slice(i, j);
            tokens.push({t: 'id', v: word, pos: i});
            i = j;
            continue;
        }
        const three = src.slice(i, i + 3);
        const two = src.slice(i, i + 2);
        if (['===', '!==', '>>>'].includes(three)) {
            tokens.push({t: 'op', v: three, pos: i});
            i += 3;
            continue;
        }
        if (['==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '++', '--'].includes(two)) {
            tokens.push({t: 'op', v: two, pos: i});
            i += 2;
            continue;
        }
        if ('+-*/%<>=!?:'.includes(ch)) {
            tokens.push({t: 'op', v: ch, pos: i});
            i++;
            continue;
        }
        if ('()[]{},.'.includes(ch)) {
            tokens.push({t: 'punc', v: ch, pos: i});
            i++;
            continue;
        }
        throw new ParseError(`不认识的字符「${ch}」`, line);
    }
    return tokens;
};

/* ---- 表达式 Pratt 解析 ---- */
class ExprParser {
    tokens: Token[];
    at = 0;
    line: number;
    constructor(tokens: Token[], line: number) {
        this.tokens = tokens;
        this.line = line;
    }
    peek(offset = 0): Token | undefined { return this.tokens[this.at + offset]; }
    take(): Token { return this.tokens[this.at++]; }
    matchPunc(v: string): boolean {
        if (this.peek()?.t === 'punc' && this.peek()?.v === v) { this.at++; return true; }
        return false;
    }
    matchOp(v: string[]): string | null {
        const t = this.peek();
        if (t?.t === 'op' && v.includes(t.v)) { this.at++; return t.v; }
        return null;
    }
    expectPunc(v: string): void {
        const t = this.take();
        if (!t || t.v !== v || t.t !== 'punc') { throw new ParseError(`这里应该是「${v}」`, this.line); }
    }
    parse(): ExprNode {
        const e = this.parseBinary(0);
        if (this.at < this.tokens.length) {
            throw new ParseError(`表达式后面多出了「${this.tokens[this.at].v}」`, this.line);
        }
        return e;
    }
    parseBinary(minPrec: number): ExprNode {
        let left = this.parseUnary();
        for (;;) {
            const t = this.peek();
            if (!t || t.t !== 'op') { break; }
            const op = t.v === '===' ? '==' : t.v === '!==' ? '!=' : t.v;
            const prec = op === '||' ? 1 : op === '&&' ? 2 :
                ['==', '!=', '<', '<=', '>', '>='].includes(op) ? 3 :
                    ['+', '-'].includes(op) ? 4 : ['*', '/', '%'].includes(op) ? 5 : 0;
            if (!prec || prec < minPrec) { break; }
            this.take();
            const right = this.parseBinary(prec + 1);
            left = {k: 'binary', op, l: left, r: right};
        }
        return left;
    }
    parseUnary(): ExprNode {
        const t = this.peek();
        if (t?.t === 'op' && ['-', '!', '+'].includes(t.v)) {
            this.take();
            return {k: 'unary', op: t.v === '+' ? '+' : t.v, x: this.parseUnary()};
        }
        if (t?.t === 'id' && (t.v === 'not')) {
            this.take();
            return {k: 'unary', op: '!', x: this.parseUnary()};
        }
        return this.parsePostfix();
    }
    parsePostfix(): ExprNode {
        let e = this.parsePrimary();
        for (;;) {
            if (this.matchPunc('.')) {
                const nameTok = this.take();
                if (!nameTok || nameTok.t !== 'id') { throw new ParseError('「.」后面应该是名字', this.line); }
                const name = nameTok.v;
                if (this.peek()?.t === 'punc' && this.peek()?.v === '(') {
                    const args = this.parseArgs();
                    if (e.k === 'ident') {
                        e = {k: 'call', callee: {k: 'member', obj: e, name}, args};
                    } else {
                        e = {k: 'call', callee: {k: 'member', obj: e, name}, args};
                    }
                } else {
                    e = {k: 'member', obj: e, name};
                }
                continue;
            }
            if (this.matchPunc('[')) {
                const idx = this.parseBinary(0);
                this.expectPunc(']');
                e = {k: 'index', obj: e, idx};
                continue;
            }
            if (this.peek()?.t === 'punc' && this.peek()?.v === '(') {
                const args = this.parseArgs();
                if (e.k === 'ident') {
                    e = {k: 'call', callee: {k: 'name', name: e.name}, args};
                } else if (e.k === 'member' && e.obj.k === 'ident') {
                    e = {k: 'call', callee: {k: 'member', obj: e.obj, name: e.name}, args};
                } else {
                    throw new ParseError('这个位置不能直接调用', this.line);
                }
                continue;
            }
            break;
        }
        return e;
    }
    parseArgs(): ExprNode[] {
        this.expectPunc('(');
        const args: ExprNode[] = [];
        if (this.matchPunc(')')) { return args; }
        for (;;) {
            args.push(this.parseBinary(0));
            if (this.matchPunc(',')) { continue; }
            this.expectPunc(')');
            break;
        }
        return args;
    }
    parsePrimary(): ExprNode {
        const t = this.take();
        if (!t) { throw new ParseError('表达式不完整', this.line); }
        if (t.t === 'num') { return {k: 'num', v: t.n ?? 0}; }
        if (t.t === 'str') { return {k: 'str', v: t.v}; }
        if (t.t === 'punc' && t.v === '(') {
            const e = this.parseBinary(0);
            this.expectPunc(')');
            return e;
        }
        if (t.t === 'punc' && t.v === '[') {
            const items: ExprNode[] = [];
            if (this.matchPunc(']')) { return {k: 'array', items}; }
            for (;;) {
                items.push(this.parseBinary(0));
                if (this.matchPunc(',')) { continue; }
                this.expectPunc(']');
                break;
            }
            return {k: 'array', items};
        }
        if (t.t === 'punc' && t.v === '{') {
            const entries: Array<[ExprNode, ExprNode]> = [];
            const close = () => this.matchPunc('}');
            if (close()) { return {k: 'dict', entries}; }
            for (;;) {
                const key = this.parseBinary(0);
                this.expectPunc(':');
                const val = this.parseBinary(0);
                entries.push([key, val]);
                if (this.matchPunc(',')) { if (close()) { break; } continue; }
                this.expectPunc('}');
                break;
            }
            return {k: 'dict', entries};
        }
        if (t.t === 'id') {
            if (t.v === 'true') { return {k: 'bool', v: true}; }
            if (t.v === 'false') { return {k: 'bool', v: false}; }
            if (t.v === 'null') { return {k: 'str', v: ''}; }
            if (t.v === 'new') {
                const nameTok = this.take();
                if (!nameTok || nameTok.t !== 'id') { throw new ParseError('new 后面应该是类名', this.line); }
                let args: ExprNode[] = [];
                if (this.peek()?.t === 'punc' && this.peek()?.v === '(') { args = this.parseArgs(); }
                return {k: 'new', name: nameTok.v, args};
            }
            return {k: 'ident', name: t.v};
        }
        throw new ParseError(`这里不该出现「${t.v}」`, this.line);
    }
}

const parseExprString = (text: string, line: number): ExprNode => {
    const trimmed = text.trim();
    if (!trimmed) { return {k: 'str', v: ''}; }
    return new ExprParser(tokenize(trimmed, line), line).parse();
};

/* ---- 行预处理：去掉行尾注释，注释单独成行；兼容 { } 写法 ---- */
interface SourceLine { indent: number; text: string; comment?: string; line: number }

const stripLineComment = (raw: string): {code: string; comment?: string} => {
    let quote = '';
    for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        if (quote) {
            if (ch === '\\') { i++; continue; }
            if (ch === quote) { quote = ''; }
            continue;
        }
        if (ch === '"' || ch === "'") { quote = ch; continue; }
        if (ch === '/' && raw[i + 1] === '*') {
            return {code: raw.slice(0, i), comment: raw.slice(i + 2).replace(/\*\/\s*$/, '')};
        }
    }
    return {code: raw};
};

const preprocess = (source: string): SourceLine[] => {
    const out: SourceLine[] = [];
    let braceDepth = 0;
    const lines = source.split(/\r?\n/);
    let inBlockComment = false;
    for (let li = 0; li < lines.length; li++) {
        let raw = lines[li];
        const line = li + 1;
        if (inBlockComment) {
            const end = raw.indexOf('*/');
            if (end >= 0) {
                raw = raw.slice(end + 2);
                inBlockComment = false;
            } else {
                continue;
            }
        }
        // 兼容 /* ... */ 跨行块注释（生成的代码是行注释，但用户可能手写块注释）
        const cleaned = stripLineComment(raw);
        let code = cleaned.code;
        let comment = cleaned.comment;
        if (comment !== undefined && comment.includes('*/')) {
            // 行内块注释结束，后面的不是注释内容
            const idx = comment.indexOf('*/');
            const after = comment.slice(idx + 2);
            comment = comment.slice(0, idx);
            code += ' ' + after;
        } else if (code.trim() === '' && comment === undefined && raw.includes('/*') && !raw.includes('*/')) {
            inBlockComment = true;
            continue;
        }
        const trimmedIndent = code.match(/^[ \t]*/)?.[0] ?? '';
        const indent = [...trimmedIndent].reduce((sum, c) => sum + (c === '\t' ? 4 : 1), 0) - braceDepth * 0;
        let text = code.trim();
        if (!text && (comment === undefined || !comment.trim())) { continue; }
        if (comment !== undefined && !text) {
            out.push({indent: Math.max(0, indent), text: '', comment: comment.trim(), line});
            continue;
        }
        if (text === '}') {
            braceDepth = Math.max(0, braceDepth - 1);
            continue;
        }
        if (text.startsWith('}')) {
            text = text.slice(1).trim();
        }
        const opensBrace = text.endsWith('{');
        if (opensBrace) { text = text.slice(0, -1).trim(); }
        if (text) {
            out.push({indent: Math.max(0, indent), text, comment: comment?.trim() || undefined, line});
        } else if (comment !== undefined && comment.trim()) {
            out.push({indent: Math.max(0, indent), text: '', comment: comment.trim(), line});
        }
        if (opensBrace) { braceDepth++; }
    }
    return out;
};

/** 找一行头部的一级括号内容（条件/参数）。 */
const parenContent = (text: string, startIdx: number, line: number): {inner: string; end: number} => {
    let i = startIdx;
    while (i < text.length && /\s/.test(text[i])) { i++; }
    if (text[i] !== '(') { throw new ParseError('这里少了一个「(」', line); }
    let depth = 0;
    let quote = '';
    for (let j = i; j < text.length; j++) {
        const ch = text[j];
        if (quote) {
            if (ch === '\\') { j++; continue; }
            if (ch === quote) { quote = ''; }
            continue;
        }
        if (ch === '"' || ch === "'") { quote = ch; continue; }
        if (ch === '(') { depth++; }
        else if (ch === ')') {
            depth--;
            if (depth === 0) { return {inner: text.slice(i + 1, j), end: j + 1}; }
        }
    }
    throw new ParseError('括号没有闭合', line);
};

/** 找赋值运算符（不进入括号/字符串/数组下标）。 */
const findTopLevelAssign = (text: string): {idx: number; op: string} | null => {
    let depth = 0;
    let quote = '';
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quote) {
            if (ch === '\\') { i++; continue; }
            if (ch === quote) { quote = ''; }
            continue;
        }
        if (ch === '"' || ch === "'") { quote = ch; continue; }
        if ('([{'.includes(ch)) { depth++; continue; }
        if (')]}'.includes(ch)) { depth--; continue; }
        if (depth !== 0) { continue; }
        const two = text.slice(i, i + 2);
        if (['+=', '-=', '*=', '/='].includes(two)) { return {idx: i, op: two}; }
        if (ch === '=' && text[i + 1] !== '=' && text[i - 1] !== '=' && text[i - 1] !== '!' && text[i - 1] !== '<' && text[i - 1] !== '>') {
            return {idx: i, op: '='};
        }
    }
    return null;
};

/* ---- 行 → 语句树 ---- */
interface LineCursor {
    lines: SourceLine[];
    at: number;
}

const parseProgram = (source: string): TopNode[] => {
    const lines = preprocess(source);
    const top: TopNode[] = [];

    const peekNonEmpty = (at: number): SourceLine | null => at < lines.length ? lines[at] : null;

    const parseBlockAt = (cursor: LineCursor, headerIndent: number): StmtNode[] => {
        // 自到：下一行缩进 > 当前行缩进（含注释行）
        const body: StmtNode[] = [];
        while (cursor.at < cursor.lines.length) {
            const ln = cursor.lines[cursor.at];
            if (ln.comment !== undefined && !ln.text) {
                if (ln.indent <= headerIndent) { break; }
                body.push({k: 'comment', text: ln.comment, line: ln.line});
                cursor.at++;
                continue;
            }
            if (ln.indent <= headerIndent) { break; }
            const stmt = parseStatement(cursor);
            if (stmt) { body.push(stmt); }
        }
        return body;
    };

    const parseIf = (cursor: LineCursor, headerLine: SourceLine): StmtNode => {
        const baseIndent = headerLine.indent;
        const branches: Array<{cond: ExprNode; body: StmtNode[]}> = [];
        let elseBody: StmtNode[] | undefined;
        const firstCond = headerLine.text.slice(2).trim();
        const firstInner = parenContent(firstCond, 0, headerLine.line).inner;
        branches.push({cond: parseExprString(firstInner, headerLine.line), body: parseBlockAt(cursor, baseIndent)});
        for (;;) {
            const next = peekNonEmpty(cursor.at);
            if (!next || next.indent !== baseIndent || !next.text) { break; }
            if (next.text === 'else' || /^else\s*$/.test(next.text)) {
                cursor.at++;
                elseBody = parseBlockAt(cursor, baseIndent);
                break;
            }
            if (/^elif\b/.test(next.text)) {
                cursor.at++;
                const inner = parenContent(next.text.slice(4).trim(), 0, next.line).inner;
                branches.push({cond: parseExprString(inner, next.line), body: parseBlockAt(cursor, baseIndent)});
                continue;
            }
            break;
        }
        return {k: 'if', branches, elseBody, line: headerLine.line};
    };

    const parseStatement = (cursor: LineCursor): StmtNode | null => {
        const ln = cursor.lines[cursor.at];
        if (!ln) { return null; }
        if (ln.comment !== undefined && !ln.text) {
            cursor.at++;
            return {k: 'comment', text: ln.comment, line: ln.line};
        }
        const text = ln.text;
        const line = ln.line;
        if (!text) { cursor.at++; return null; }
        // 变量声明：int x = 0 / str s = "" / bool b = true / list xs = [] / dict d = {}
        const decl = /^(int|float|str|bool|list|dict|var)\s+([\p{L}_][\p{L}\p{N}_]*)(?:\s*=\s*(.+))?$/u.exec(text);
        if (decl) {
            cursor.at++;
            return {
                k: 'decl', declType: decl[1], name: decl[2],
                value: decl[3] ? parseExprString(decl[3], line) : undefined, line
            };
        }
        if (/^if\b/.test(text)) {
            cursor.at++;
            return parseIf(cursor, ln);
        }
        if (/^elif\b/.test(text) || text === 'else') {
            throw new ParseError('「else / elif」前面少了对应的 if', line);
        }
        if (/^while\b/.test(text)) {
            cursor.at++;
            const callsWhile = /^while\s*\(\s*true\s*\)$/.test(text);
            if (callsWhile) {
                return {k: 'forever', body: parseBlockAt(cursor, ln.indent), line};
            }
            const inner = parenContent(text.slice(5).trim(), 0, line).inner;
            return {k: 'while', expr: parseExprString(inner, line), body: parseBlockAt(cursor, ln.indent), line};
        }
        if (/^forever\b/.test(text)) {
            cursor.at++;
            return {k: 'forever', body: parseBlockAt(cursor, ln.indent), line};
        }
        if (/^repeat\b/.test(text)) {
            cursor.at++;
            const rest = text.slice(6).trim();
            const inner = rest.startsWith('(') ? parenContent(rest, 0, line).inner : rest;
            return {k: 'repeat', expr: parseExprString(inner, line), body: parseBlockAt(cursor, ln.indent), line};
        }
        if (/^for\b/.test(text)) {
            cursor.at++;
            const rest = text.slice(3).trim();
            const body = parseBlockAt(cursor, ln.indent);
            // for x in expr
            const mIn = /^([\p{L}_][\p{L}\p{N}_]*)\s+in\s+(.+)$/u.exec(rest);
            if (mIn) {
                return {k: 'forIn', varName: mIn[1], iterable: parseExprString(mIn[2], line), body, line};
            }
            // for x = a to b [step s]
            const mTo = /^([\p{L}_][\p{L}\p{N}_]*)\s*=\s*(.+?)\s+to\s+(.+?)(?:\s+step\s+(.+))?$/u.exec(rest);
            if (mTo) {
                return {
                    k: 'forRange', varName: mTo[1], from: parseExprString(mTo[2], line),
                    to: parseExprString(mTo[3], line), step: mTo[4] ? parseExprString(mTo[4], line) : {k: 'num', v: 1},
                    body, line
                };
            }
            throw new ParseError('for 循环写法不认识（应是 for i = 1 to 10 step 1 或 for x in 列表）', line);
        }
        if (/^wait\s+until\b/.test(text)) {
            cursor.at++;
            const rest = text.slice('wait until'.length).trim();
            const inner = rest.startsWith('(') ? parenContent(rest, 0, line).inner : rest;
            return {k: 'waitUntil', expr: parseExprString(inner, line), line};
        }
        if (/^wait\b/.test(text)) {
            cursor.at++;
            const rest = text.slice(4).trim();
            const inner = rest.startsWith('(') ? parenContent(rest, 0, line).inner : rest;
            return {k: 'wait', value: parseExprString(inner, line), line};
        }
        if (/^return\b/.test(text)) {
            cursor.at++;
            return {k: 'return', value: parseExprString(text.slice(6).trim(), line), line};
        }
        if (/^break\b/.test(text)) {
            cursor.at++;
            return {k: 'break', line};
        }
        if (/^continue\b/.test(text) || /^balo\b/.test(text)) {
            cursor.at++;
            return {k: 'continue', line};
        }
        if (/^stop\b/.test(text)) {
            cursor.at++;
            return {k: 'stop', line};
        }
        // 自增/自减
        const inc = /^([\p{L}_][\p{L}\p{N}_]*)(\+\+|--)$/u.exec(text);
        if (inc) {
            cursor.at++;
            return {k: 'change', name: inc[1], value: {k: 'num', v: inc[2] === '++' ? 1 : -1}, line};
        }
        const assign = findTopLevelAssign(text);
        if (assign) {
            cursor.at++;
            const lhs = text.slice(0, assign.idx).trim();
            const rhs = parseExprString(text.slice(assign.idx + assign.op.length).trim(), line);
            // 列表/字典下标赋值
            if (lhs.endsWith(']')) {
                const lb = lhs.indexOf('[');
                if (lb > 0) {
                    const obj = parseExprString(lhs.slice(0, lb), line);
                    const idxText = lhs.slice(lb + 1, -1);
                    return {k: 'indexAssign', obj, index: parseExprString(idxText, line), value: rhs, op: assign.op, line};
                }
            }
            // 对象字段赋值 obj.field = value / self.field = value
            if (lhs.includes('.')) {
                const dot = lhs.lastIndexOf('.');
                const objText = lhs.slice(0, dot).trim();
                const field = lhs.slice(dot + 1).trim();
                if (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(field)) {
                    return {k: 'memberAssign', obj: parseExprString(objText, line), name: field, value: rhs, op: assign.op, line};
                }
            }
            if (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(lhs)) {
                if (assign.op === '=') { return {k: 'assign', name: lhs, value: rhs, line}; }
                return {k: 'change', name: lhs, value: rhs, op: assign.op, line};
            }
            throw new ParseError('赋值左边应该是变量名、列表[下标] 或 对象.字段', line);
        }
        // 普通表达式语句
        cursor.at++;
        return {k: 'expr', expr: parseExprString(text, line), line};
    };

    const cursor: LineCursor = {lines, at: 0};
    while (cursor.at < lines.length) {
        const ln = lines[cursor.at];
        if (ln.comment !== undefined && !ln.text) {
            // 顶层注释先挂在顶层语句里
            top.push({k: 'comment', text: ln.comment, line: ln.line});
            cursor.at++;
            continue;
        }
        if (ln.indent > 0 && ln.text) {
            // 缩进不合法：由上面的语句块消费；这里兜底当成顶层
            ln.indent = 0;
        }
        const text = ln.text;
        const line = ln.line;
        if (/^function\b/.test(text) || /^fn\b/.test(text)) {
            const m = /^(?:function|fn)\s+([\p{L}_][\p{L}\p{N}_]*)\s*/u.exec(text);
            if (!m) { throw new ParseError('function 后面应该是函数名', line); }
            const after = text.slice(m[0].length);
            const inner = after.trim().startsWith('(') ? parenContent(after, 0, line).inner : '';
            const params = inner.split(',').map(s => s.trim()).filter(Boolean).map(s => s.split('=')[0].trim()).filter(Boolean);
            cursor.at++;
            const body = parseBlockAt(cursor, ln.indent);
            top.push({k: 'function', name: m[1], params, body, line});
            continue;
        }
        if (/^class\b/.test(text)) {
            const m = /^class\s+([\p{L}_][\p{L}\p{N}_]*)(?:\s+extends\s+([\p{L}_][\p{L}\p{N}_]*))?/u.exec(text);
            if (!m) { throw new ParseError('class 后面应该是类名', line); }
            cursor.at++;
            const members: ClassNode['members'] = [];
            // 类体按缩进直接读：字段声明 `int hp = 100` / `hp = 100`，方法 `function jump(x)`
            while (cursor.at < lines.length) {
                const ml = lines[cursor.at];
                if (ml.comment !== undefined && !ml.text) { cursor.at++; continue; }
                if (!ml.text) { cursor.at++; continue; }
                if (ml.indent <= ln.indent) { break; }
                const mt = ml.text;
                const fm = /^(?:function|fn)\s+([\p{L}_][\p{L}\p{N}_]*)\s*/u.exec(mt);
                if (fm) {
                    const after = mt.slice(fm[0].length);
                    const inner = after.trim().startsWith('(') ? parenContent(after, 0, ml.line).inner : '';
                    const params = inner.split(',').map(s => s.trim()).filter(Boolean).map(s => s.split('=')[0].trim()).filter(Boolean);
                    cursor.at++;
                    const mbody = parseBlockAt(cursor, ml.indent);
                    members.push({k: 'method', name: fm[1], params, body: mbody});
                    continue;
                }
                const st = parseStatement(cursor);
                if (!st) { continue; }
                if ((st.k === 'decl' || st.k === 'assign') && st.name) {
                    members.push({k: 'field', name: st.name, value: st.value ?? {k: 'num', v: 0}});
                }
            }
            top.push({k: 'class', name: m[1], parent: m[2] ?? '', members, line});
            continue;
        }
        if (/^event\s*\./.test(text)) {
            cursor.at++;
            const e = parseExprString(text, line);
            if (e.k !== 'call' || e.callee.k !== 'member' || e.callee.obj.k !== 'ident') {
                throw new ParseError('事件脚本应该写成 event.when_flag_clicked()', line);
            }
            const body = parseBlockAt(cursor, ln.indent);
            top.push({k: 'event', name: `${e.callee.obj.name}.${e.callee.name}`, args: e.args, body, line});
            continue;
        }
        const stmt = parseStatement(cursor);
        if (stmt) { top.push(stmt); }
    }
    return top;
};

/* ---- 解析结果 → Blockly XML ---- */
interface BuildCtx {
    vars: VarInfo[];
    byName: Map<string, VarInfo>;
    procs: Map<string, ProcInfo>;
    dicts: Set<string>;
    newVars: VarInfo[];
    varSeq: number;
    procSeq: number;
    errors: string[];
}

const xmlEsc = (s: string): string => s
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const nodeXml = (type: string, body: string, extra = ''): string =>
    `<block type="${xmlEsc(type)}"${extra}>${body}</block>`;

const fieldXml = (name: string, value: string): string =>
    `<field name="${xmlEsc(name)}">${xmlEsc(value)}</field>`;

const varFieldXml = (name: string, v: VarInfo): string =>
    `<field name="${xmlEsc(name)}" id="${xmlEsc(v.id)}">${xmlEsc(v.name)}</field>`;

const valXml = (name: string, blockXml: string): string =>
    `<value name="${xmlEsc(name)}">${blockXml}</value>`;

const stmtXml = (name: string, body: string): string =>
    `<statement name="${xmlEsc(name)}">${body}</statement>`;

export interface ParseResult {
    xml: string;
    variables: VarInfo[];
    errors: string[];
    /** 解析出的积木数量，用于驱动界面提示 */
    blockCount: number;
}

export const parseCopperToXml = (source: string, knownVariables: VarInfo[] = [], knownProcedures: ProcInfo[] = []): ParseResult => {
    const errors: string[] = [];
    let top: TopNode[] = [];
    try {
        top = parseProgram(source);
    } catch (e) {
        if (e instanceof ParseError) {
            errors.push(`第 ${e.line} 行：${e.message}`);
        } else {
            errors.push(String(e));
        }
        return {xml: '', variables: [], errors, blockCount: 0};
    }
    const ctx: BuildCtx = {
        vars: knownVariables.map(v => ({...v})),
        byName: new Map(),
        procs: new Map(),
        dicts: new Set(),
        newVars: [],
        varSeq: 0,
        procSeq: 0,
        errors
    };
    // 同名时列表与标量分开：用「list:名称」键优先，标量用 plain 名称
    for (const v of ctx.vars) {
        const key = v.isList ? `list:${v.name}` : v.name;
        if (!ctx.byName.has(key)) { ctx.byName.set(key, v); }
    }
    for (const p of knownProcedures) {
        if (!ctx.procs.has(p.display)) { ctx.procs.set(p.display, {...p}); }
    }

    const ensureVar = (name: string, isList = false): VarInfo => {
        const key = isList ? `list:${name}` : name;
        const existing = ctx.byName.get(key) ?? (isList ? ctx.vars.find(v => v.name === name && v.isList) : ctx.vars.find(v => v.name === name && !v.isList));
        if (existing) {
            if (!ctx.byName.has(key)) { ctx.byName.set(key, existing); }
            return existing;
        }
        const id = `flvar_${Date.now().toString(36)}_${++ctx.varSeq}_${name.replace(/[^\p{L}\p{N}]/gu, '_')}`;
        const v: VarInfo = {id, name, isList};
        ctx.vars.push(v);
        ctx.byName.set(key, v);
        ctx.newVars.push(v);
        return v;
    };
    const lookupVar = (name: string, preferList = false): VarInfo => {
        if (preferList) {
            return ctx.byName.get(`list:${name}`) ?? ctx.vars.find(v => v.name === name && v.isList) ?? ensureVar(name, true);
        }
        return ctx.byName.get(name) ?? ctx.vars.find(v => v.name === name && !v.isList) ??
            ctx.vars.find(v => v.name === name) ?? ensureVar(name, false);
    };
    const isKnownList = (name: string): boolean =>
        !!ctx.byName.get(`list:${name}`) || ctx.vars.some(v => v.name === name && v.isList);

    const stmtHasReturn = (stmts: StmtNode[]): boolean => stmts.some((s) => {
        if (s.k === 'return') { return true; }
        if (s.body && stmtHasReturn(s.body)) { return true; }
        if (s.elseBody && stmtHasReturn(s.elseBody)) { return true; }
        if (s.branches && s.branches.some(br => stmtHasReturn(br.body))) { return true; }
        return false;
    });

    // 先登记函数声明，支持先调用后定义
    for (const node of top) {
        if (node.k !== 'function') { continue; }
        const existing = ctx.procs.get(node.name);
        const hasReturn = stmtHasReturn(node.body);
        if (existing) {
            existing.argNames = node.params;
        } else {
            const argIds = node.params.map(() => `flarg_${Date.now().toString(36)}_${++ctx.procSeq}`);
            const proccode = node.params.length ? `${node.name} ${node.params.map(() => '%s').join(' ')}` : node.name;
            ctx.procs.set(node.name, {
                proccode,
                display: node.name,
                argIds,
                argNames: node.params,
                argTypes: node.params.map(() => 's'),
                returnType: hasReturn ? 'string' : 'none',
                isGlobal: false
            });
        }
    }
    // 变量声明提前登记（顶层 + 事件/函数体内的 list/dict/标量声明都要先登记，
    // 因为 chain 是倒着生成的：不先登记的话前面的 `分数表.push(i)` 会被当成对象方法）
    const preRegisterDecls = (stmts: StmtNode[]): void => {
        for (const st of stmts) {
            if (st.k === 'decl') {
                if (st.declType === 'list') {
                    ensureVar(st.name ?? '', true);
                } else {
                    ensureVar(st.name ?? '', false);
                    if (st.declType === 'dict') { ctx.dicts.add(st.name ?? ''); }
                }
            }
            if (st.body) { preRegisterDecls(st.body); }
            if (st.elseBody) { preRegisterDecls(st.elseBody); }
            if (st.branches) { st.branches.forEach(br => preRegisterDecls(br.body)); }
        }
    };
    for (const node of top) {
        if (node.k === 'function' || node.k === 'event') {
            preRegisterDecls(node.body);
        } else if (node.k === 'if') {
            preRegisterDecls([node]);
        }
    }

    const countBlocksXml = (xml: string): number => (xml.match(/<block\b/g) ?? []).length;

    /* ---- 表达式 → XML ---- */

    const stdSpecFor = (ns: string, fn: string) => STDLIB_SPECS.find(s => s.ns === ns && s.fn === fn) ?? null;

    const exprXml = (e: ExprNode, hint: 'number' | 'string' | 'bool' | 'auto' = 'auto'): string => {
        switch (e.k) {
        case 'num':
            return nodeXml('math_number', fieldXml('NUM', String(e.v)));
        case 'str':
            return nodeXml('text', fieldXml('TEXT', e.v));
        case 'bool':
            return nodeXml('operator_equals',
                valXml('OPERAND1', nodeXml('math_number', fieldXml('NUM', e.v ? '1' : '0'))) +
                valXml('OPERAND2', nodeXml('math_number', fieldXml('NUM', '1'))));
        case 'ident': {
            const list = ctx.byName.get(`list:${e.name}`);
            if (list || (hint === 'auto' && isKnownList(e.name) && !ctx.byName.has(e.name))) {
                return nodeXml('data_listcontents', varFieldXml('LIST', list ?? lookupVar(e.name, true)));
            }
            // 函数参数（当前解析上下文里登记为局部参数）
            if (paramStack.length && paramStack[paramStack.length - 1].has(e.name)) {
                return nodeXml('argument_reporter_string_number', fieldXml('VALUE', e.name));
            }
            return nodeXml('data_variable', varFieldXml('VARIABLE', lookupVar(e.name, false)));
        }
        case 'unary': {
            if (e.op === '-') {
                return nodeXml('copper_subtract',
                    valXml('NUM1', exprXml({k: 'num', v: 0}, 'number')) + valXml('NUM2', exprXml(e.x, 'number')));
            }
            if (e.op === '!') {
                return nodeXml('copper_not', valXml('OPERAND', exprXml(e.x, 'bool')));
            }
            return exprXml(e.x, hint);
        }
        case 'binary': {
            const op = e.op;
            const map: Record<string, [string, string, string]> = {
                '+': ['copper_add', 'NUM1', 'NUM2'], '-': ['copper_subtract', 'NUM1', 'NUM2'],
                '*': ['copper_multiply', 'NUM1', 'NUM2'], '/': ['copper_divide', 'NUM1', 'NUM2'],
                '%': ['copper_mod', 'NUM1', 'NUM2'],
                '>': ['copper_gt', 'OPERAND1', 'OPERAND2'], '<': ['copper_lt', 'OPERAND1', 'OPERAND2'],
                '==': ['copper_equals', 'OPERAND1', 'OPERAND2'],
                '&&': ['copper_and', 'OPERAND1', 'OPERAND2'], '||': ['copper_or', 'OPERAND1', 'OPERAND2']
            };
            if (op === '!=') {
                const eq = nodeXml('copper_equals',
                    valXml('OPERAND1', exprXml(e.l)) + valXml('OPERAND2', exprXml(e.r)));
                return nodeXml('copper_not', valXml('OPERAND', eq));
            }
            const ent = map[op];
            if (!ent) { throw new ParseError(`不支持的运算符「${op}」`, 0); }
            return nodeXml(ent[0], valXml(ent[1], exprXml(e.l)) + valXml(ent[2], exprXml(e.r)));
        }
        case 'member': {
            if (e.obj.k === 'ident' && e.obj.name === 'self') {
                return nodeXml('copper_self_get', fieldXml('FIELD', e.name));
            }
            return nodeXml('copper_field_get', valXml('OBJECT', exprXml(e.obj)) + fieldXml('FIELD', e.name));
        }
        case 'index': {
            // dict[key] / list[index] / copper_list_item
            const base = e.obj;
            if (base.k === 'ident') {
                const listVar = ctx.byName.get(`list:${base.name}`);
                // 列表 0 基下标已经在 Copper 侧；若变量是列表，直接映射 copper_list_item
                if (listVar || isKnownList(base.name)) {
                    return nodeXml('copper_list_item',
                        valXml('LIST', exprXml(base, 'string')) + valXml('INDEX', exprXml(e.idx, 'number')));
                }
                if (ctx.dicts.has(base.name)) {
                    return nodeXml('copper_dict_get',
                        valXml('DICT', exprXml(base, 'string')) + valXml('KEY', exprXml(e.idx)));
                }
            }
            // 默认：字典取值（Copper 最常见的 d["key"]）
            return nodeXml('copper_dict_get', valXml('DICT', exprXml(e.obj)) + valXml('KEY', exprXml(e.idx)));
        }
        case 'array': {
            // 仅用于变量声明 / 空列表；表达式里返回文本
            return nodeXml('text', fieldXml('TEXT', JSON.stringify(e.items)));
        }
        case 'dict': {
            return nodeXml('copper_dict_new', '');
        }
        case 'new': {
            return nodeXml('copper_class_new',
                fieldXml('CLASS', e.name) +
                ['ARG1', 'ARG2', 'ARG3'].map((a, i) => e.args[i] ? valXml(a, exprXml(e.args[i])) : '').join(''));
        }
        case 'call': {
            return callXml(e.callee, e.args, hint);
        }
        }
    };

    const paramStack: Array<Set<string>> = [];

    const callXml = (callee: Callee, args: ExprNode[], hint: 'number' | 'string' | 'bool' | 'auto' = 'auto'): string => {
        if (callee.k === 'name') {
            const name = callee.name;
            // 用户函数
            if (ctx.procs.has(name)) {
                const p = ctx.procs.get(name)!;
                const isExpr = hint !== 'auto' || p.returnType !== 'none';
                return procedureCallXml(p, args, isExpr);
            }
            // 内建 / 伪 Copper 调用
            const simpleMap: Record<string, {type: string; inputs: string[]}> = {
                round: {type: 'copper_round', inputs: ['NUM']},
                abs: {type: 'copper_abs', inputs: ['VALUE']},
                floor: {type: 'copper_floor', inputs: ['VALUE']},
                ceil: {type: 'copper_ceil', inputs: ['VALUE']},
                sqrt: {type: 'copper_sqrt', inputs: ['VALUE']},
                pow: {type: 'copper_pow', inputs: ['A', 'B']},
                atan2: {type: 'copper_atan2', inputs: ['Y', 'X']},
                log: {type: 'copper_log', inputs: ['VALUE']},
                log10: {type: 'copper_mathop', inputs: ['NUM']},
                exp: {type: 'copper_mathop', inputs: ['NUM']},
                pow10: {type: 'copper_mathop', inputs: ['NUM']},
                sin: {type: 'copper_mathop', inputs: ['NUM']},
                cos: {type: 'copper_mathop', inputs: ['NUM']},
                tan: {type: 'copper_mathop', inputs: ['NUM']},
                asin: {type: 'copper_mathop', inputs: ['NUM']},
                acos: {type: 'copper_mathop', inputs: ['NUM']},
                atan: {type: 'copper_mathop', inputs: ['NUM']},
                min: {type: 'copper_min', inputs: ['A', 'B']},
                max: {type: 'copper_max', inputs: ['A', 'B']},
                join: {type: 'copper_join', inputs: ['STRING1', 'STRING2']},
                contain: {type: 'copper_contains', inputs: ['STRING1', 'STRING2']},
                type: {type: 'copper_type_of', inputs: ['VALUE']},
                int: {type: 'copper_to_int', inputs: ['VALUE']},
                float: {type: 'copper_to_float', inputs: ['VALUE']},
                str: {type: 'copper_to_str', inputs: ['VALUE']},
                bool: {type: 'copper_to_bool', inputs: ['VALUE']},
                range: {type: 'copper_range', inputs: ['FROM', 'TO']},
                len: {type: isListExpr(args[0]) ? 'copper_list_len' : 'copper_length', inputs: [isListExpr(args[0]) ? 'LIST' : 'STRING']},
                char: {type: 'copper_letter_of', inputs: ['STRING', 'LETTER']},
                substr: {type: 'copper_str_substr', inputs: ['VALUE', 'START', 'LEN']},
                indexof: {type: 'copper_str_indexof', inputs: ['VALUE', 'NEEDLE']},
                'random.rand': {type: 'copper_random', inputs: ['FROM', 'TO']}
            };
            if (name === 'random.rand') {
                return nodeXml('copper_random', valXml('FROM', exprXml(args[0] ?? {k: 'num', v: 0})) + valXml('TO', exprXml(args[1] ?? {k: 'num', v: 1})));
            }
            const simple = simpleMap[name];
            if (simple) {
                let xml = nodeXml(simple.type, simple.inputs.map((inp, i) => valXml(inp, exprXml(args[i] ?? {k: 'str', v: ''}))).join(''));
                if (simple.type === 'copper_mathop') {
                    const opName = name === 'log10' ? 'log' : name === 'exp' ? 'e ^' : name === 'pow10' ? '10 ^' : name;
                    xml = xml.replace('</block>', `${fieldXml('OPERATOR', opName)}</block>`);
                }
                return xml;
            }
            if (name === 'PI') { return nodeXml('copper_pi', ''); }
            // 未知函数：按自制积木调用兜底，登记一个隐式函数
            let p = ctx.procs.get(name);
            if (!p) {
                const argIds = args.map(() => `flarg_${Date.now().toString(36)}_${++ctx.procSeq}`);
                const proccode = args.length ? `${name} ${args.map(() => '%s').join(' ')}` : name;
                p = {
                    proccode, display: name, argIds, argNames: argIds.map((_, i) => `arg${i + 1}`),
                    argTypes: argIds.map(() => 's'), returnType: 'string', isGlobal: false
                };
                ctx.procs.set(name, p);
            }
            return procedureCallXml(p, args, true);
        }
        // receiver.method(...)
        const recv = callee.obj;
        const method = callee.name;
        // 伪 Copper 动作/外观/侦测命名空间
        if (recv.k === 'ident' && !isKnownList(recv.name) && !ctx.byName.has(recv.name)) {
            const ns = recv.name;
            const full = `${ns}.${method}`;
            const spec = CALL_REVERSE[full];
            if (spec) {
                if (spec.fields?.length) {
                    let xml = '';
                    spec.fields.forEach((fn, i) => {
                        const a = args[i];
                        xml += fieldXml(fn, a?.k === 'str' ? a.v : a?.k === 'ident' ? a.name : '');
                    });
                    const offset = spec.fields.length;
                    xml += spec.inputs.map((inp, i) => valXml(inp, exprXml(args[offset + i] ?? {k: 'str', v: ''}))).join('');
                    return nodeXml(spec.opcode, xml);
                }
                const inputs = spec.inputs.map((inp, i) => valXml(inp, exprXml(args[i] ?? {k: 'str', v: ''}))).join('');
                return nodeXml(spec.opcode, inputs);
            }
            // 标准库
            const std = stdSpecFor(ns, method);
            if (std) {
                return stdCallXml(std, args);
            }
        }
        // 字符串 / 列表 / 字典的方法 → 对应积木
        const methodXml = methodCallToBlock(recv, method, args);
        if (methodXml) { return methodXml; }
        // self.method(...) / obj.method(...)
        if (recv.k === 'ident' && recv.name === 'self') {
            return nodeXml('copper_self_call',
                fieldXml('METHOD', method) + args.slice(0, 3).map((a, i) => valXml(`ARG${i + 1}`, exprXml(a))).join(''));
        }
        return nodeXml('copper_method_call',
            valXml('OBJECT', exprXml(recv)) + fieldXml('METHOD', method) +
            args.slice(0, 3).map((a, i) => valXml(`ARG${i + 1}`, exprXml(a))).join(''));
    };

    const isListExpr = (e: ExprNode | undefined): boolean => {
        if (!e) { return false; }
        if (e.k === 'ident') { return isKnownList(e.name); }
        if (e.k === 'index' && e.obj.k === 'ident') { return isKnownList(e.obj.name); }
        return false;
    };

    const methodCallToBlock = (recv: ExprNode, method: string, args: ExprNode[]): string | null => {
        // 字典方法
        const recvXml = () => exprXml(recv);
        if (method === 'get' && args.length >= 1) {
            return nodeXml('copper_dict_get', valXml('DICT', recvXml()) + valXml('KEY', exprXml(args[0])));
        }
        if (method === 'has') {
            return nodeXml('copper_dict_has', valXml('DICT', recvXml()) + valXml('KEY', exprXml(args[0] ?? {k: 'str', v: ''})));
        }
        if (method === 'keys') { return nodeXml('copper_dict_keys', valXml('DICT', recvXml())); }
        if (method === 'values') { return nodeXml('copper_dict_values', valXml('DICT', recvXml())); }
        // 列表方法
        const isList = recv.k === 'ident' ? isKnownList(recv.name) : recv.k === 'index';
        if (isList) {
            const listVar = recv.k === 'ident' ? lookupVar(recv.name, true) : null;
            const listXml = recv.k === 'ident' ? nodeXml('data_listcontents', varFieldXml('LIST', listVar!)) : exprXml(recv);
            const listInp = (type: string, extra: string) => nodeXml(type, valXml('LIST', listXml) + extra);
            if (method === 'contains') { return listInp('copper_list_contains2', valXml('ITEM', exprXml(args[0] ?? {k: 'str', v: ''}))); }
            if (method === 'index_of') { return listInp('copper_list_indexof', valXml('ITEM', exprXml(args[0] ?? {k: 'str', v: ''}))); }
            if (method === 'sum') { return listInp('copper_list_sum', ''); }
            if (method === 'join') { return listInp('copper_list_join', valXml('SEP', exprXml(args[0] ?? {k: 'str', v: ','}))); }
            if (method === 'slice') { return listInp('copper_list_slice', valXml('START', exprXml(args[0] ?? {k: 'num', v: 0})) + valXml('END', exprXml(args[1] ?? {k: 'num', v: 0}))); }
            if (method === 'count') { return listInp('data_itemcountinlist', valXml('ITEM', exprXml(args[0] ?? {k: 'str', v: ''}))); }
            if (method === 'len') { return listInp('copper_list_len', ''); }
            return null;
        }
        // 字符串方法
        const strMethodMap: Record<string, [string, string[]]> = {
            starts_with: ['copper_starts_with', ['STRING1', 'STRING2']],
            ends_with: ['copper_ends_with', ['STRING1', 'STRING2']],
            replace: ['copper_replace', ['STRING1', 'STRING2', 'STRING3']],
            repeat: ['copper_str_repeat', ['VALUE', 'TIMES']],
            chars: ['copper_str_chars', ['VALUE']],
            to_int: ['copper_text_to_int', ['VALUE']],
            to_float: ['copper_text_to_float', ['VALUE']],
            upper: ['copper_str_upper', ['VALUE']],
            lower: ['copper_str_lower', ['VALUE']],
            trim: ['copper_str_trim', ['VALUE']],
            split: ['copper_str_split', ['VALUE', 'SEP']]
        };
        const sm = strMethodMap[method];
        if (sm && args.length >= sm[1].length - 1) {
            const inp = sm[1];
            const parts = [valXml(inp[0], recvXml())];
            for (let i = 1; i < inp.length; i++) {
                parts.push(valXml(inp[i], exprXml(args[i - 1] ?? {k: 'str', v: ''})));
            }
            return nodeXml(sm[0], parts.join(''));
        }
        return null;
    };

    const stdCallXml = (std: ReturnType<typeof stdSpecFor> & object, args: ExprNode[]): string => {
        const count = (std.args ?? []).length;
        const inputs = Array.from({length: count}, (_, i) => {
            const fallback = std.args?.[i]?.[1] ?? '';
            const a = args[i] ?? {k: 'str' as const, v: fallback};
            return valXml(`ARG${i + 1}`, exprXml(a));
        }).join('');
        return nodeXml(stdBlockType(std), inputs);
    };

    const procedureCallXml = (p: ProcInfo, args: ExprNode[], asExpr: boolean): string => {
        const isReporter = asExpr && p.returnType !== 'none';
        const type = isReporter ? 'procedures_call_with_return' : 'procedures_call';
        const inputs = p.argIds.map((aid, i) => valXml(aid, exprXml(args[i] ?? {k: 'str', v: ''}))).join('');
        return `<block type="${type}"><mutation ${procAttrs(p)}></mutation>${inputs}</block>`;
    };

    const procAttrs = (p: ProcInfo): string => {
        const isReporter = p.returnType !== 'none';
        const attrs: string[] = [
            `proccode="${xmlEsc(p.proccode)}"`,
            `argumentids="${xmlEsc(JSON.stringify(p.argIds))}"`,
            `argumentnames="${xmlEsc(JSON.stringify(p.argNames))}"`,
            `warp="false"`,
            `isreporter="${isReporter ? 'true' : 'false'}"`,
            `isglobal="${p.isGlobal ? 'true' : 'false'}"`,
            `returntype="${xmlEsc(p.returnType)}"`,
            `argumentoptions="${xmlEsc('[]')}"`
        ];
        // callerDomToMutation 需要 generateshadows（布尔）
        attrs.push(`generateshadows="false"`);
        return attrs.join(' ');
    };

    /* ---- 语句 → XML（next 链） ---- */
    const chain = (stmts: StmtNode[]): string => {
        let outXml = '';
        for (let i = stmts.length - 1; i >= 0; i--) {
            let xml = stmtNodeXml(stmts[i]);
            if (!xml) { continue; }
            if (outXml) {
                if (xml.endsWith('/>')) {
                    xml = xml.slice(0, -2) + `><next>${outXml}</next></block>`;
                } else if (xml.endsWith('</block>')) {
                    xml = xml.slice(0, -'</block>'.length) + `<next>${outXml}</next></block>`;
                }
            }
            outXml = xml;
        }
        return outXml;
    };

    const exprStatementToBlock = (e: ExprNode): string => {
        if (e.k !== 'call') {
            // 表达式语句不是调用：丢掉或转换成注释
            throw new ParseError('这一行不是可执行的积木调用', 0);
        }
        const callee = e.callee;
        const args = e.args;
        if (callee.k === 'name') {
            const name = callee.name;
            // 用户函数（命令）
            if (ctx.procs.has(name)) {
                return procedureCallXml(ctx.procs.get(name)!, args, false);
            }
            // 未知函数：也当命令调用
            const p = ctx.procs.get(name);
            if (p) { return procedureCallXml(p, args, false); }
            const argIds = args.map(() => `flarg_${Date.now().toString(36)}_${++ctx.procSeq}`);
            const proccode = args.length ? `${name} ${args.map(() => '%s').join(' ')}` : name;
            const np: ProcInfo = {
                proccode, display: name, argIds, argNames: argIds.map((_, i) => `arg${i + 1}`),
                argTypes: argIds.map(() => 's'), returnType: 'none', isGlobal: false
            };
            ctx.procs.set(name, np);
            return procedureCallXml(np, args, false);
        }
        const recv = callee.obj;
        const method = callee.name;
        if (recv.k === 'ident' && !isKnownList(recv.name) && !ctx.byName.has(recv.name)) {
            const ns = recv.name;
            const full = `${ns}.${method}`;
            const spec = CALL_REVERSE[full];
            if (spec) {
                if (spec.opcode === 'copper_event_broadcast' || spec.opcode === 'copper_event_broadcast_wait') {
                    const msg = args[0]?.k === 'str' ? args[0].v : (args[0]?.k === 'ident' ? args[0].name : '');
                    return nodeXml(spec.opcode,
                        `<value name="BROADCAST_INPUT"><shadow type="event_broadcast_menu"><field name="BROADCAST_OPTION">${xmlEsc(msg)}</field></shadow></value>`);
                }
                if (spec.opcode === 'copper_looks_set_effect' || spec.opcode === 'copper_looks_change_effect') {
                    const effect = args[0]?.k === 'str' ? args[0].v : 'COLOR';
                    const inputName = spec.opcode === 'copper_looks_set_effect' ? 'VALUE' : 'CHANGE';
                    return nodeXml(spec.opcode,
                        fieldXml('EFFECT', effect) + valXml(inputName, exprXml(args[1] ?? args[0] ?? {k: 'num', v: 0})));
                }
                if (spec.opcode === 'copper_looks_layer_by') {
                    // change_layer_by(n[, "forward"|"backward"])；负数代表 backward
                    let numArg: ExprNode = args[0] ?? {k: 'num', v: 1};
                    let neg = false;
                    if (numArg.k === 'unary' && numArg.op === '-' && numArg.x.k === 'num') {
                        neg = true;
                        numArg = numArg.x;
                    }
                    const fb = args[1]?.k === 'str' ? args[1].v : (neg ? 'backward' : 'forward');
                    return nodeXml('copper_looks_layer_by',
                        valXml('NUM', exprXml(numArg)) + fieldXml('FORWARD_BACKWARD', fb));
                }
                if (spec.fields?.length && args.length >= spec.inputs.length) {
                    // 事件/key 等参数填到字段上
                    let xml = '';
                    spec.fields.forEach((fn, i) => {
                        const a = args[i];
                        const text = a?.k === 'str' ? a.v : a?.k === 'ident' ? a.name : '';
                        xml += fieldXml(fn, text);
                    });
                    for (let i = 0; i < spec.inputs.length; i++) {
                        xml += valXml(spec.inputs[i], exprXml(args[spec.fields.length + i] ?? {k: 'str', v: ''}));
                    }
                    return nodeXml(spec.opcode, xml);
                }
                if (spec.fields?.length) {
                    // 字段参数：按字符串值填字段
                    let xml = '';
                    spec.fields.forEach((fn, i) => {
                        const a = args[i];
                        const text = a?.k === 'str' ? a.v : a?.k === 'ident' ? a.name : '';
                        xml += fieldXml(fn, text);
                    });
                    return nodeXml(spec.opcode, xml);
                }
                if (spec.opcode === 'copper_sense_reset_timer' || spec.inputs.length === 0) {
                    return nodeXml(spec.opcode, '');
                }
                return nodeXml(spec.opcode, spec.inputs.map((inp, i) => valXml(inp, exprXml(args[i] ?? {k: 'str', v: ''}))).join(''));
            }
            // 标准库语句
            const std = stdSpecFor(ns, method);
            if (std) { return stdCallXml(std, args); }
        }
        // 列表方法作为语句
        if (recv.k === 'ident' && isKnownList(recv.name)) {
            const listVar = lookupVar(recv.name, true);
            const listField = varFieldXml('LIST', listVar);
            if (method === 'push' && args[0]) {
                return nodeXml('data_addtolist', listField + valXml('ITEM', exprXml(args[0])));
            }
            if (method === 'clear') {
                return nodeXml('data_deletealloflist', listField);
            }
            if (method === 'remove' && args[0]) {
                // Copper 0 基 → 积木 1 基
                return nodeXml('data_deleteoflist', listField + valXml('INDEX', indexPlusOneXml(args[0])));
            }
            if (method === 'insert' && args[1]) {
                return nodeXml('data_insertatlist',
                    listField + valXml('INDEX', indexPlusOneXml(args[0] ?? {k: 'num', v: 0})) + valXml('ITEM', exprXml(args[1])));
            }
        }
        // 字典方法作为语句
        if (method === 'remove' && recv.k === 'ident' && (ctx.dicts.has(recv.name) || args[0]?.k === 'str')) {
            return nodeXml('copper_dict_delete', valXml('DICT', exprXml(recv)) + valXml('KEY', exprXml(args[0] ?? {k: 'str', v: ''})));
        }
        // 对象方法调用语句
        if (recv.k === 'ident' && recv.name === 'self') {
            return nodeXml('copper_self_call',
                fieldXml('METHOD', method) + args.slice(0, 3).map((a, i) => valXml(`ARG${i + 1}`, exprXml(a))).join(''));
        }
        // monitor.show_variable / ptr.write / object.set 等辅助命名空间
        if (recv.k === 'ident') {
            const ns = recv.name;
            if (ns === 'monitor') {
                const name = args[0]?.k === 'str' ? args[0].v : '';
                if (method === 'show_variable') { return nodeXml('data_showvariable', varFieldXml('VARIABLE', lookupVar(name, false))); }
                if (method === 'hide_variable') { return nodeXml('data_hidevariable', varFieldXml('VARIABLE', lookupVar(name, false))); }
                if (method === 'show_list') { return nodeXml('data_showlist', varFieldXml('LIST', lookupVar(name, true))); }
                if (method === 'hide_list') { return nodeXml('data_hidelist', varFieldXml('LIST', lookupVar(name, true))); }
            }
            if (ns === 'ptr') {
                if (method === 'write') {
                    return nodeXml('copper_ptr_set', valXml('PTR', exprXml(args[0] ?? {k: 'str', v: ''})) + valXml('VALUE', exprXml(args[1] ?? {k: 'str', v: ''})));
                }
                if (method === 'free') {
                    return nodeXml('copper_ptr_free', valXml('PTR', exprXml(args[0] ?? {k: 'str', v: ''})));
                }
            }
            if (ns === 'object') {
                if (method === 'set') {
                    return nodeXml('copper_obj_set',
                        valXml('OBJECT', exprXml(args[0] ?? {k: 'str', v: ''})) + valXml('FIELD', exprXml(args[1] ?? {k: 'str', v: ''})) + valXml('VALUE', exprXml(args[2] ?? {k: 'str', v: ''})));
                }
                if (method === 'delete') {
                    return nodeXml('copper_obj_delete', valXml('OBJECT', exprXml(args[0] ?? {k: 'str', v: ''})) + valXml('FIELD', exprXml(args[1] ?? {k: 'str', v: ''})));
                }
            }
        }
        // 通用对象方法语句
        return nodeXml('copper_method_do',
            valXml('OBJECT', exprXml(recv)) + fieldXml('METHOD', method) +
            args.slice(0, 3).map((a, i) => valXml(`ARG${i + 1}`, exprXml(a))).join(''));
    };

    const indexPlusOneXml = (e: ExprNode): string => {
        if (e.k === 'num') { return exprXml({k: 'num', v: e.v + 1}, 'number'); }
        if (e.k === 'binary' && e.op === '-' && e.r.k === 'num' && e.r.v === 1) {
            return exprXml(e.l, 'number');
        }
        return exprXml({k: 'binary', op: '+', l: e, r: {k: 'num', v: 1}}, 'number');
    };

    /** 解析出来的语句节点 → Blockly XML 节点（不含 next）。 */
    const stmtNodeXml = (st: StmtNode): string => {
        switch (st.k) {
        case 'comment':
            return nodeXml('copper_comment', fieldXml('TEXT', st.text ?? ''));
        case 'decl': {
            if (st.declType === 'list') {
                ensureVar(st.name ?? '', true);
                return '';
            }
            if (st.declType === 'dict') {
                ensureVar(st.name ?? '', false);
                ctx.dicts.add(st.name ?? '');
                return '';
            }
            const v = ensureVar(st.name ?? '', false);
            if (!st.value) { return ''; }
            return nodeXml('data_setvariableto',
                varFieldXml('VARIABLE', v) + valXml('VALUE', exprXml(st.value)));
        }
        case 'assign': {
            const target = st.name ?? '';
            // 列表/字典类型变量：如果被当标量 set 值，用 data_setvariableto（兼容）
            const v = lookupVar(target, false);
            return nodeXml('data_setvariableto',
                varFieldXml('VARIABLE', v) + valXml('VALUE', exprXml(st.value ?? {k: 'str', v: ''})));
        }
        case 'change': {
            const v = lookupVar(st.name ?? '', false);
            return nodeXml('data_changevariableby',
                varFieldXml('VARIABLE', v) + valXml('VALUE', exprXml(st.value ?? {k: 'num', v: 1})));
        }
        case 'indexAssign': {
            const obj = st.obj!;
            const idx = st.index ?? {k: 'num', v: 0};
            // 列表赋值 → data_replaceitemoflist
            if (obj.k === 'ident' && isKnownList(obj.name)) {
                const withOne = indexPlusOneXml(idx);
                return nodeXml('data_replaceitemoflist',
                    varFieldXml('LIST', lookupVar(obj.name, true)) + valXml('INDEX', withOne) + valXml('ITEM', exprXml(st.value ?? {k: 'str', v: ''})));
            }
            // 字典/一般对象下标赋值 → copper_dict_set
            return nodeXml('copper_dict_set',
                valXml('DICT', exprXml(obj)) + valXml('KEY', exprXml(idx)) + valXml('VALUE', exprXml(st.value ?? {k: 'str', v: ''})));
        }
        case 'memberAssign': {
            const obj = st.obj!;
            if (obj.k === 'ident' && obj.name === 'self') {
                return nodeXml('copper_self_set', fieldXml('FIELD', st.name ?? 'field') + valXml('VALUE', exprXml(st.value ?? {k: 'str', v: ''})));
            }
            return nodeXml('copper_field_set',
                valXml('OBJECT', exprXml(obj)) + fieldXml('FIELD', st.name ?? 'field') + valXml('VALUE', exprXml(st.value ?? {k: 'str', v: ''})));
        }
        case 'expr':
            return exprStatementToBlock(st.expr!);
        case 'if': {
            const branches = st.branches ?? [];
            const hasElif = branches.length > 1;
            const hasElse = !!st.elseBody;
            let type: string;
            if (!hasElif && !hasElse) { type = 'copper_if'; }
            else { type = 'copper_if_else'; }
            let inner = '';
            branches.forEach((br, i) => {
                const cname = i === 0 ? 'CONDITION' : `CONDITION${i + 1}`;
                const bname = i === 0 ? 'SUBSTACK' : `SUBSTACK${i + 2}`;
                inner += valXml(cname, exprXml(br.cond, 'bool'));
                inner += stmtXml(bname, chain(br.body));
            });
            if (hasElse) {
                inner += stmtXml('SUBSTACK2', chain(st.elseBody ?? []));
            }
            let mutation = '';
            if (hasElif) {
                mutation = `<mutation elif="${branches.length - 1}" else="${hasElse ? 'true' : 'false'}"></mutation>`;
            } else if (hasElse) {
                mutation = '<mutation elif="0" else="true"></mutation>';
            }
            return `<block type="${type}">${mutation}${inner}</block>`;
        }
        case 'while':
            return nodeXml('copper_while', valXml('CONDITION', exprXml(st.expr ?? {k: 'str', v: ''}, 'bool')) +
                stmtXml('SUBSTACK', chain(st.body ?? [])));
        case 'repeat':
            return nodeXml('copper_repeat', valXml('TIMES', exprXml(st.expr ?? {k: 'num', v: 10}, 'number')) +
                stmtXml('SUBSTACK', chain(st.body ?? [])));
        case 'forever':
            return nodeXml('copper_forever', stmtXml('SUBSTACK', chain(st.body ?? [])));
        case 'forRange': {
            const v = lookupVar(st.varName ?? 'i', false);
            return nodeXml('copper_for',
                varFieldXml('VARIABLE', v) + valXml('FROM', exprXml(st.from ?? {k: 'num', v: 1})) +
                valXml('TO', exprXml(st.to ?? {k: 'num', v: 10})) + valXml('STEP', exprXml(st.step ?? {k: 'num', v: 1})) +
                stmtXml('SUBSTACK', chain(st.body ?? [])));
        }
        case 'forIn': {
            const v = lookupVar(st.varName ?? 'item', false);
            const iter = st.iterable ?? {k: 'str', v: ''};
            // 字典变量或明显字典字面量 → copper_forin_dict
            const isDict = (iter.k === 'ident' && ctx.dicts.has(iter.name)) || iter.k === 'dict';
            const type = isDict ? 'copper_forin_dict' : 'copper_forin';
            return nodeXml(type,
                valXml(isDict ? 'DICT' : 'LIST', exprXml(iter)) + varFieldXml('VARIABLE', v) +
                stmtXml('SUBSTACK', chain(st.body ?? [])));
        }
        case 'wait':
            return nodeXml('copper_wait', valXml('DURATION', exprXml(st.value ?? {k: 'num', v: 1}, 'number')));
        case 'waitUntil':
            return nodeXml('copper_wait_until', valXml('CONDITION', exprXml(st.expr ?? {k: 'str', v: ''}, 'bool')));
        case 'return':
            return nodeXml('copper_return', valXml('VALUE', exprXml(st.value ?? {k: 'str', v: ''})));
        case 'break':
            return nodeXml('copper_break', '');
        case 'continue':
            return nodeXml('copper_continue', '');
        case 'stop':
            return nodeXml('copper_stop', fieldXml('STOP_OPTION', 'all'));
        }
    };

    /* ---- 顶层节点 → 带坐标的 <block> ---- */
    const buildTopXml = (): {xml: string; blockCount: number} => {
        let y = 40;
        const parts: string[] = [];
        const addRoot = (type: string, inner: string) => {
            parts.push(`<block type="${xmlEsc(type)}" x="40" y="${y}">${inner}</block>`);
            y += 60 + Math.max(1, (inner.match(/<block\b/g) ?? []).length + 1) * 100;
        };

        for (const node of top) {
            if (node.k === 'decl') { continue; }
            if (node.k === 'comment') {
                addRoot('copper_comment', fieldXml('TEXT', node.text ?? ''));
                continue;
            }
            if (node.k === 'function') {
                const p = ctx.procs.get(node.name)!;
                const bodyStmts = node.body;
                // 参数名进入作用域，让体内 reporter 走 argument_reporter
                paramStack.push(new Set(node.params));
                const nextXml = chain(bodyStmts);
                paramStack.pop();
                const mutationAttrs = [
                    `proccode="${xmlEsc(p.proccode)}"`,
                    `argumentids="${xmlEsc(JSON.stringify(p.argIds))}"`,
                    `argumentnames="${xmlEsc(JSON.stringify(node.params))}"`,
                    `argumentdefaults="${xmlEsc(JSON.stringify(node.params.map(() => '')))}"`,
                    `warp="false"`,
                    `isglobal="false"`,
                    `returntype="${xmlEsc(p.returnType)}"`,
                    `argumentoptions="${xmlEsc('[]')}"`,
                    `isreporter="${p.returnType !== 'none' ? 'true' : 'false'}"`
                ].join(' ');
                const inner = stmtXml('custom_block',
                    `<shadow type="procedures_prototype"><mutation ${mutationAttrs}></mutation></shadow>`) +
                    (nextXml ? `<next>${nextXml}</next>` : '');
                addRoot('procedures_definition', inner);
                continue;
            }
            if (node.k === 'class') {
                // 类体成员 → copper_class_field / copper_method_def 语句链
                const memberStmts: StmtNode[] = [];
                for (const m of node.members) {
                    if (m.k === 'field') {
                        memberStmts.push({k: 'expr', expr: {k: 'call', callee: {k: 'name', name: '__field__'}, args: []}});
                    }
                }
                // 直接把成员链手工拼出来
                let memberXml = '';
                for (let i = node.members.length - 1; i >= 0; i--) {
                    const m = node.members[i];
                    let xml: string;
                    if (m.k === 'field') {
                        xml = nodeXml('copper_class_field', fieldXml('FIELD', m.name) + valXml('VALUE', exprXml(m.value)));
                    } else {
                        paramStack.push(new Set(m.params));
                        const bXml = chain(m.body);
                        paramStack.pop();
                        xml = nodeXml('copper_method_def', fieldXml('METHOD', m.name) + fieldXml('PARAMS', m.params.join(', ')) +
                            stmtXml('SUBSTACK', bXml));
                    }
                    if (memberXml) { xml = xml.replace(/<\/block>$/, `<next>${memberXml}</next></block>`); }
                    memberXml = xml;
                }
                addRoot('copper_class_def', fieldXml('CLASS_NAME', node.name) + fieldXml('PARENT', node.parent) +
                    stmtXml('SUBSTACK', memberXml));
                continue;
            }
            if (node.k === 'event') {
                const [ns, ev] = node.name.split('.');
                if (ns !== 'event') { throw new ParseError(`未知命名空间 ${ns}`, node.line ?? 0); }
                let type = '';
                let inner = '';
                if (ev === 'when_flag_clicked') { type = 'copper_event_when_flag'; }
                else if (ev === 'when_sprite_clicked') { type = 'copper_event_when_sprite_click'; }
                else if (ev === 'when_stage_clicked') { type = 'copper_event_when_stage_click'; }
                else if (ev === 'when_key_pressed') {
                    type = 'copper_event_when_key';
                    const a = node.args[0];
                    inner += fieldXml('KEY_OPTION', a?.k === 'str' ? a.v : a?.k === 'ident' ? a.name : 'space');
                } else if (ev === 'when_broadcast_received') {
                    type = 'copper_event_when_broadcast';
                    const a = node.args[0];
                    inner += fieldXml('BROADCAST_OPTION', a?.k === 'str' ? a.v : a?.k === 'ident' ? a.name : '消息');
                } else {
                    throw new ParseError(`不认识的事件 ${node.name}`, node.line ?? 0);
                }
                const nextXml = chain(node.body);
                if (nextXml) { inner += `<next>${nextXml}</next>`; }
                addRoot(type, inner);
                continue;
            }
            // 普通顶层语句：如果连续多条，串成一叠（像工作区里没有帽子的积木）
            const xml = stmtNodeXml(node);
            if (!xml) { continue; }
            const m = /^<block type="([^"]+)"[^>]*>([\s\S]*)<\/block>$/.exec(xml);
            if (m) {
                addRoot(m[1], m[2]);
            }
        }
        return {xml: parts.join(''), blockCount: countBlocksXml(parts.join(''))};
    };

    let built: {xml: string; blockCount: number};
    try {
        built = buildTopXml();
    } catch (e) {
        if (e instanceof ParseError) {
            errors.push(e.line ? `第 ${e.line} 行：${e.message}` : e.message);
        } else {
            errors.push(String(e));
        }
        return {xml: '', variables: ctx.newVars, errors, blockCount: 0};
    }
    return {
        xml: `<xml xmlns="https://developers.google.com/blockly/xml">${built.xml}</xml>`,
        variables: ctx.newVars,
        errors,
        blockCount: built.blockCount
    };
};