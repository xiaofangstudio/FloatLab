/**
 * Generates app/src/lib/float-copper-catalog.js from Copper's language catalogs.
 * Run: node tools/gen-copper-blocks.mjs
 *
 * Every construct in core.json and every command in stage.json becomes at least
 * one block, plus the builtins/operators/methods listed by core.json expressions.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
    COPPER_FUNCTIONS,
    COPPER_FUNCTION_GROUPS,
    STDLIB_FUNCTION_GROUPS
} from './copper-functions-data.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..');
const corePath = path.join(root, '..', 'Copper', 'language', 'catalog', 'core.json');
const stagePath = path.join(root, '..', 'Copper', 'language', 'catalog', 'stage.json');
const outPath = path.join(root, 'app', 'src', 'lib', 'float-copper-catalog.js');

const core = JSON.parse(fs.readFileSync(corePath, 'utf8'));
const stage = JSON.parse(fs.readFileSync(stagePath, 'utf8'));

const KEYWORDS = new Set([
    'for', 'in', 'range', 'to', 'step', 'if', 'elif', 'else', 'while', 'wait', 'until',
    'break', 'out', 'continue', 'return', 'fn', 'function', 'f', 'class', 'extends',
    'new', 'self', 'print', 'ask', 'ans', 'time', 'read', 'reset', 'import', 'list',
    'add', 'del', 'insert', 'replace', 'with', 'at', 'len', 'dict', 'key', 'main', 'loop',
    'try', 'catch', 'finally', 'throw', 'and', 'or', 'not', 'true', 'false', 'null',
    'nil', 'none', 'int', 'float', 'str', 'bool', 'ptr', 'addr', 'var', 'super', 'this',
    'showvar', 'show', 'hide', 'walk', 'move', 'jump', 'click', 'flag', 'sprite', 'pause',
    'stop', 'code', 'change', 'trigger', 'sendbc', 'onbc', 'clone', 'delclones', 'onclone',
    'clonelimit', 'edgehit', 'hit', 'color', 'colors', 'dir', 'setx', 'sety', 'gotoxy'
]);

const TYPE_HINTS = ['int', 'float', 'str', 'bool', 'list', 'dict', 'ptr', 'addr'];

const cleanSyntax = syntax => {
    const first = String(syntax).split('\n')[0].trim();
    return first.replace(/\s*\{$/, '').replace(/\/$/, '').trim();
};

const buildMessage = syntax => {
    const params = [];
    const addParam = value => {
        params.push(String(value).trim() || `参数${params.length + 1}`);
        return `%${params.length}`;
    };
    // Quoted examples are editable values, not fixed labels.
    let text = String(syntax).replace(/(["'])(.*?)\1/gu, (match, quote, inner) => addParam(inner));
    // Any identifier that is not a keyword and not directly followed by "(" is an editable slot.
    // Han-script words are Copper's natural-language placeholders (条件 / 列表 / 表达式 ...).
    text = text.replace(/([A-Za-z_][A-Za-z0-9_]*|\p{Script=Han}+)/gu, (word, _match, offset, whole) => {
        if (KEYWORDS.has(word) || TYPE_HINTS.includes(word)) return word;
        const rest = whole.slice(offset + word.length);
        if (/^\s*\(/.test(rest) || /^\s*\./.test(rest)) return word;
        return addParam(word);
    });
    return {message: text, params};
};

const sanitize = value => String(value).replace(/[^A-Za-z0-9_]/g, '_');

const CATEGORIES = [
    {
        id: 'control',
        label: '控制',
        color: '#FFAB19',
        secondary: '#CF8B17',
        icon: 'control',
        sources: ['control'],
        prefix: 'copper_core'
    },
    {
        id: 'data',
        label: '变量',
        color: '#FF8C1A',
        secondary: '#DB6E00',
        icon: 'variables',
        sources: ['variable', 'list', 'dict', 'pointer'],
        prefix: 'copper_core'
    },
    {
        id: 'procedures',
        label: '函数',
        color: '#FF6680',
        secondary: '#FF3355',
        icon: 'myblocks',
        sources: ['class', 'function'],
        prefix: 'copper_core'
    },
    {
        id: 'operators',
        label: '运算',
        color: '#40BF4A',
        secondary: '#389438',
        icon: 'operators',
        sources: ['math', 'compare', 'logic', 'string'],
        prefix: 'copper_core'
    },
    {
        id: 'sensing',
        label: '侦测',
        color: '#4CBFE6',
        secondary: '#2E8EB8',
        icon: 'sensing',
        sources: ['io', 'runtime', 'module', 'trivia', 'diagnostic', 'sensing', 'collision'],
        prefix: 'copper_core'
    },
    {
        id: 'motion',
        label: '运动',
        color: '#4C97FF',
        secondary: '#3373CC',
        icon: 'motion',
        sources: ['motion'],
        prefix: 'float_stage'
    },
    {
        id: 'looks',
        label: '外观',
        color: '#9966FF',
        secondary: '#774DCB',
        icon: 'looks',
        sources: ['looks', 'costume'],
        prefix: 'float_stage'
    },
    {
        id: 'pen',
        label: '画笔',
        color: '#0FBD8C',
        secondary: '#0B8E69',
        icon: 'operators',
        sources: ['pen'],
        prefix: 'float_stage'
    }
];

// One language, one category rail. Copper's function library is folded into
// the ordinary game-building categories; there is deliberately no "Copper"
// or "stdlib" category.
const FUNCTION_CATEGORY_BY_GROUP = {
    math: 'operators',
    logic: 'operators',
    text: 'operators',
    text_methods: 'operators',
    memory: 'operators',
    convert: 'operators',
    random: 'operators',
    re: 'operators',
    collection: 'operators',
    list_methods: 'operators',
    dict: 'operators',
    dict_methods: 'operators',
    data: 'operators',
    json: 'operators',
    system: 'sensing',
    os: 'sensing',
    net: 'sensing',
    time: 'sensing',
    ui: 'looks'
};

const FUNCTION_GROUP_ORDER = [
    'math', 'logic', 'text', 'text_methods',
    'collection', 'list_methods', 'dict', 'dict_methods',
    'memory', 'convert', 'system', 'os', 'data', 'json', 'time',
    'random', 'ui', 're', 'net'
];
const FUNCTION_GROUP_LABEL = {
    ...Object.fromEntries(
        [...COPPER_FUNCTION_GROUPS, ...STDLIB_FUNCTION_GROUPS].map(group => [group.id, group.label])
    ),
    // Group names describe what a child can do in the game, not which Copper
    // namespace happens to implement it.
    text_methods: '文本操作',
    list_methods: '列表操作',
    dict_methods: '字典操作',
    system: '文件与系统',
    os: '文件与环境',
    data: '数据表',
    json: '数据交换',
    time: '日期与时间',
    random: '随机数',
    ui: '界面',
    re: '文本匹配',
    net: '网络'
};

const findSourceCategory = id => CATEGORIES.find(category => category.sources.includes(id));

const coreConstructs = core.constructs.filter(item => item.syntax);
const blocks = [];

for (const construct of coreConstructs) {
    const category = findSourceCategory(construct.category);
    if (!category) continue;
    const syntax = cleanSyntax(construct.syntax);
    const {message, params} = buildMessage(syntax);
    const isReporter = Boolean(construct.result) ||
        ['math', 'compare', 'logic', 'string'].includes(construct.category);
    const isHat = construct.ast === 'time_trigger' || construct.ast === 'var_trigger';
    blocks.push({
        type: `${category.prefix}_${sanitize(construct.ast)}`,
        message,
        params,
        body: Boolean(construct.body),
        reporter: isReporter,
        hat: isHat,
        category: category.id,
        source: 'core',
        ast: construct.ast
    });
}

for (const group of stage.groups) {
    const category = findSourceCategory(group.group);
    if (!category) continue;
    for (const command of group.commands) {
        const syntax = cleanSyntax(command.syntax);
        const {message, params} = buildMessage(syntax);
        const isHat = /^(click_|on_|main)/.test(command.ast);
        const body = String(command.syntax).includes('{');
        blocks.push({
            type: `${category.prefix}_${sanitize(command.ast)}`,
            message,
            params,
            body,
            reporter: false,
            hat: isHat,
            category: category.id,
            source: 'stage',
            ast: command.ast
        });
    }
}

// Operators and builtins from core.json expressions.
const mathCategory = CATEGORIES.find(category => category.id === 'operators');
const systemCategory = CATEGORIES.find(category => category.id === 'sensing');

const OPERATOR_SLUG = {
    '+': 'add',
    '-': 'sub',
    '*': 'mul',
    '/': 'div',
    '%': 'mod',
    '//': 'idiv',
    '**': 'pow',
    '==': 'eq',
    '!=': 'ne',
    '===': 'seq',
    '!==': 'sne',
    '<': 'lt',
    '>': 'gt',
    '<=': 'le',
    '>=': 'ge',
    '<<': 'shl',
    '>>': 'shr',
    '&': 'band',
    '|': 'bor',
    '^': 'bxor',
    '&&': 'and',
    '||': 'or'
};
const binaryOps = Object.keys(OPERATOR_SLUG);
for (const op of binaryOps) {
    blocks.push({
        type: `copper_op_${OPERATOR_SLUG[op]}`,
        message: `%1 ${op} %2`,
        params: [],
        inputs: ['A', 'B'],
        body: false,
        reporter: true,
        category: 'operators',
        source: 'operator',
        ast: `op_${op}`
    });
}
blocks.push({
    type: 'copper_op_ternary',
    message: '%1 ? %2 : %3',
    params: [],
    inputs: ['COND', 'THEN', 'ELSE'],
    body: false,
    reporter: true,
    category: 'operators',
    source: 'operator',
    ast: 'op_ternary'
});
for (const op of ['-', '+', '!', '~']) {
    const slug = {'-': 'neg', '+': 'pos', '!': 'not', '~': 'bnot'}[op];
    blocks.push({
        type: `copper_unary_${slug}`,
        message: `${op} %1`,
        params: [],
        inputs: ['A'],
        body: false,
        reporter: true,
        category: 'operators',
        source: 'operator',
        ast: `unary_${op}`
    });
}
blocks.push({
    type: 'copper_op_address',
    message: '& %1',
    params: [],
    inputs: ['A'],
    body: false,
    reporter: true,
    category: 'operators',
    source: 'operator',
    ast: 'op_address'
});
blocks.push({
    type: 'copper_op_deref',
    message: '* %1',
    params: [],
    inputs: ['A'],
    body: false,
    reporter: true,
    category: 'operators',
    source: 'operator',
    ast: 'op_deref'
});
blocks.push({
    type: 'copper_op_ptr_write',
    message: '写指针 %1 = %2',
    params: ['指针', '值'],
    paramTypes: ['any', 'any'],
    inputs: [],
    body: false,
    reporter: false,
    category: 'operators',
    source: 'operator',
    ast: 'op_ptr_write'
});

// Every Copper function is a first-class reporter block. The generated
// manifest is the single source of truth for names, arity, labels and shadows.
for (const fn of COPPER_FUNCTIONS) {
    const type = fn.type || `copper_builtin_${sanitize(fn.name)}`;
    blocks.push({
        type,
        message: fn.label,
        uiMessage: fn.label,
        params: fn.params,
        paramTypes: fn.paramTypes,
        body: false,
        reporter: true,
        category: FUNCTION_CATEGORY_BY_GROUP[fn.group] || 'operators',
        group: fn.group,
        source: 'function',
        ast: fn.method ? `${fn.method}_${fn.name}` : fn.name,
        call: fn.call,
        method: fn.method || null
    });
}

const escapeXml = value => String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const shadowFor = (block, index) => {
    const name = block.params ? block.params[index] : null;
    const inputName = block.params && block.params.length ? `ARG${index}` : (block.inputs || [])[index];
    if (!inputName) return '';
    if (block.type === 'copper_core_for_range' && index === 1) {
        return `<value name="${inputName}"><shadow type="math_number"><field name="NUM">10</field></shadow></value>`;
    }
    const paramType = block.paramTypes ? block.paramTypes[index] : null;
    if (paramType === 'boolean') {
        return `<value name="${inputName}"><shadow type="logic_boolean"><field name="BOOL">TRUE</field></shadow></value>`;
    }
    if (paramType === 'text' || paramType === 'any' || paramType === 'list' ||
        paramType === 'dict' || paramType === 'function') {
        const text = paramType === 'list' ? '列表' :
            paramType === 'dict' ? '字典' :
                paramType === 'function' ? '函数' : (name || '文本');
        return `<value name="${inputName}"><shadow type="text"><field name="TEXT">${escapeXml(text)}</field></shadow></value>`;
    }
    const textLike = name && (/名称|类名|父类|方法名|字段|变量名|键|文本|问题|列表|字典|name|组名|路径|文件|文件夹|消息|广播/.test(name) || name === 'i');
    const firstIdentifier = index === 0 && /for_range|for_to|for_in|var_decl|var_assign|var_compound|var_inc|var_dec/.test(block.ast || '');
    if (name && /条件/.test(name)) {
        return `<value name="${inputName}"><shadow type="logic_boolean"><field name="BOOL">TRUE</field></shadow></value>`;
    }
    if (textLike || firstIdentifier) {
        const text = name === '问题' ? '你好' : (name === 'i' ? 'i' : (name || 'x'));
        return `<value name="${inputName}"><shadow type="text"><field name="TEXT">${escapeXml(text)}</field></shadow></value>`;
    }
    return `<value name="${inputName}"><shadow type="math_number"><field name="NUM">${name && /^-?\d+(\.\d+)?$/.test(String(name).trim()) ? escapeXml(String(name).trim()) : '0'}</field></shadow></value>`;
};

const UI_MESSAGES = {
    copper_core_main_loop: '重复执行',
    copper_core_wait: '等待 0.5 秒',
    copper_core_for_range: '让 %1 从 0 遍历到 %2',
    copper_core_for_to: '让 %1 从 1 遍历到 10',
    copper_core_for_in: '遍历 %2，当前项是 %1',
    copper_core_if_block: '如果 %1',
    copper_core_elif_block: '否则如果 %1',
    copper_core_else: '否则',
    copper_core_if_elif_else: '否则如果 %1',
    copper_core_while_block: '当 %1 时重复',
    copper_core_break: '跳出循环',
    copper_core_continue: '继续',
    copper_core_wait_to: '等待直到 %1',
    copper_core_if_out: '如果越界 %1',
    copper_core_stop: '停止',
    copper_core_return: '返回 %1',
    copper_core_func_def: '定义函数',
    copper_core_func_call: '调用函数',
    copper_core_var_decl: '新建变量 %1 = %2',
    copper_core_var_assign: '设置 %1 = %2',
    copper_core_var_inc: '%1 增加 1',
    copper_core_var_dec: '%1 减少 1',
    copper_core_list_new: '新建列表 %1',
    copper_core_list_add: '把 %1 加入 %2',
    copper_core_list_del: '删除 %1 的第 %2 项',
    copper_core_list_insert: '把 %1 插入 %2 的第 %3 项',
    copper_core_list_rep: '把 %1 的第 %2 项设为 %3',
    copper_core_list_read: '读取 %1 的第 %2 项',
    copper_core_list_len: '列表 %1 的长度',
    copper_core_list_in: '%2 包含 %1',
    copper_core_dict_new: '新建字典 %1',
    copper_core_dict_set: '把字典 %1 的 %2 设为 %3',
    copper_core_dict_read: '读取字典 %1 的 %2',
    copper_core_dict_del: '删除字典 %1 的 %2',
    copper_core_dict_allkey: '字典 %1 的所有键',
    copper_core_dict_allval: '字典 %1 的所有值',
    copper_core_dict_in: '字典 %1 包含键 %2',
    copper_core_destructure: '解构为 %1 和 %2',
    copper_core_func_def: '定义函数 %1(%2 = %3)',
    copper_core_try: '尝试',
    copper_core_throw: '抛出 %1',
    copper_core_multi_return: '返回 %1, %2',
    copper_op_address: '取地址 %1',
    copper_op_deref: '解引用 %1',
    copper_op_ptr_write: '写指针 %1 = %2'
};

// These advanced forms are kept for projects that already contain them, but
// they are not shown in the starter palette: their raw operator text reads as
// a large empty box and cannot be edited safely without a dedicated operator
// picker.
// The Copper language is the only language in the editor. These labels are
// deliberately written as native Chinese, not as a second "Copper block set".
Object.assign(UI_MESSAGES, {
    // 类 / 函数
    copper_core_class_def: '定义类 %1',
    copper_core_field_decl: '字段 %1',
    copper_core_method_def: '定义方法 %1',
    copper_core_new: '新建 %1',
    copper_core_self: '自己.%1 或 %2',
    copper_core_member_access: '读取成员 %1',
    copper_core_member_assign: '设置成员 %1 = %2',

    // 系统
    copper_core_print: '输出 %1',
    copper_core_ask: '询问 %1 并等待',
    copper_core_ans: '回答',
    copper_core_time_read: '读取计时器',
    copper_core_time_res: '重置计时器',
    copper_core_import_file: '导入文件 %1',
    copper_core_import_folder: '导入文件夹 %1',
    copper_core_comment: '注释 %1',
    copper_core_group_start: '分组开始 %1',
    copper_core_mouse_hit: '鼠标碰到 %1',
    copper_core_mouse_dist: '鼠标到 %1 的距离',
    copper_core_mouse_down: '鼠标按下',
    copper_core_mouse_down_on: '鼠标在 %1 上按下',
    copper_core_mouse_down_sprite: '鼠标按下角色 %1',
    copper_core_edgehit: '碰到边缘',
    copper_core_hit_sprite: '碰到角色 %1',
    copper_core_hit_color: '碰到颜色 %1',
    copper_core_hit_colors: '碰到颜色 %1 到 %2',

    // 数学 / 比较 / 逻辑 / 文本
    copper_core_math_add: '%1 + %2',
    copper_core_math_sub: '%1 - %2',
    copper_core_math_mul: '%1 × %2',
    copper_core_math_div: '%1 ÷ %2',
    copper_core_math_mod: '%1 除以 %2 的余数',
    copper_core_math_pow: '%1 的 %2 次方',
    copper_core_math_rand: '%1 到 %2 的随机数',
    copper_core_math_sqrt: '%1 的平方根',
    copper_core_math_abs: '%1 的绝对值',
    copper_core_math_floor: '向下取整 %1',
    copper_core_math_ceil: '向上取整 %1',
    copper_core_math_round: '四舍五入 %1',
    copper_core_cmp_lt: '%1 < %2',
    copper_core_cmp_eq: '%1 = %2',
    copper_core_cmp_gt: '%1 > %2',
    copper_core_logic_and: '%1 且 %2',
    copper_core_logic_or: '%1 或 %2',
    copper_core_logic_not: '不是 %1',
    copper_core_str_join: '连接 %1 和 %2',
    copper_core_str_char: '%1 的第 %2 个字符',
    copper_core_str_len: '%1 的长度',
    copper_core_str_contain: '%1 包含 %2',
    copper_builtin_sin: '%1 的正弦',
    copper_builtin_cos: '%1 的余弦',
    copper_builtin_tan: '%1 的正切',
    copper_builtin_asin: '%1 的反正弦',
    copper_builtin_acos: '%1 的反余弦',
    copper_builtin_atan: '%1 的反正切',
    copper_builtin_atan2: '%1 和 %2 的反正切',
    copper_builtin_log: '%1 的对数',
    copper_builtin_exp: '%1 的指数',
    copper_builtin_min: '%1 和 %2 的较小值',
    copper_builtin_max: '%1 和 %2 的较大值',
    copper_builtin_idiv: '%1 除以 %2 的整数商',
    copper_builtin_random: '%1 到 %2 的随机数',
    copper_builtin_alloc: '分配 %1 个 %2',
    copper_builtin_free: '释放 %1',
    copper_builtin_int: '转整数 %1',
    copper_builtin_float: '转小数 %1',
    copper_builtin_str: '转文本 %1',
    copper_builtin_bool: '转布尔 %1',
    copper_builtin_type: '%1 的类型',
    copper_builtin_len: '%1 的长度',
    copper_builtin_range: '%1 到 %2 的范围',
    copper_builtin_dictallkey: '%1 的所有键',
    copper_builtin_dictallval: '%1 的所有值',
    copper_builtin_upper: '%1 转大写',
    copper_builtin_lower: '%1 转小写',
    copper_builtin_trim: '去掉 %1 首尾空格',
    copper_builtin_split: '把 %1 按 %2 拆分',
    copper_builtin_indexof: '%1 中 %2 的位置',
    copper_builtin_substr: '%1 从 %2 开始的一部分',

    // 文本 / 列表 / 字典方法（只保留能直接操作的）
    copper_method_string_upper: '%1 转大写',
    copper_method_string_lower: '%1 转小写',
    copper_method_string_trim: '去掉 %1 首尾空格',
    copper_method_string_split: '把 %1 按空白拆分',
    copper_method_string_chars: '%1 的每个字符',
    copper_method_string_to_int: '%1 转整数',
    copper_method_string_to_float: '%1 转小数',
    copper_method_string_len: '%1 的长度',
    copper_method_list_pop: '%1 的末项',
    copper_method_list_sort: '把 %1 排序',
    copper_method_list_reverse: '把 %1 倒序',
    copper_method_list_sum: '%1 的总和',
    copper_method_list_clear: '清空 %1',
    copper_method_list_len: '%1 的长度',
    copper_method_dict_keys: '%1 的所有键',
    copper_method_dict_values: '%1 的所有值',
    copper_method_dict_items: '%1 的所有键值',
    copper_method_dict_len: '%1 的长度',

    // 运动
    float_stage_clear: '清空舞台',
    float_stage_move: '移动 %1，%2',
    float_stage_jump: '跳跃',
    float_stage_rotright: '右转 %1 度',
    float_stage_rotleft: '左转 %1 度',
    float_stage_dir: '面向 %1 度',
    float_stage_gotoxy: '移到横向 %1 纵向 %2',
    float_stage_setx: '将横向设为 %1',
    float_stage_sety: '将纵向设为 %1',
    float_stage_addx: '将横向增加 %1',
    float_stage_addy: '将纵向增加 %1',
    float_stage_show: '显示',
    float_stage_hide: '隐藏',
    float_stage_setsizepct: '大小设为 %1%',
    float_stage_addsizepct: '大小增加 %1%',
    float_stage_setbrightness: '亮度设为 %1',
    float_stage_setcolor: '颜色设为 %1',
    float_stage_addcolor: '颜色增加 %1',
    float_stage_setalpha: '透明度设为 %1',
    float_stage_switchcost: '换成造型 %1',
    float_stage_costnum: '造型编号 %1',
    float_stage_dirsprite: '面向角色 %1',
    float_stage_flipx: '水平翻转 %1',
    float_stage_flipy: '垂直翻转 %1',
    float_stage_setflipx: '水平翻转',
    float_stage_setflipy: '垂直翻转',
    float_stage_flip_mode: '翻转模式 %1',

    // 画笔
    float_stage_pendown: '落笔',
    float_stage_penup: '抬笔',
    float_stage_clearpen: '清空画笔',
    float_stage_pencolor: '画笔颜色设为 %1',
    float_stage_pensize: '画笔粗细设为 %1',
    float_stage_stamp: '图章',

    // 侦测
    float_stage_mouse_x: '鼠标横向',
    float_stage_mouse_y: '鼠标纵向',
    float_stage_sprite_x: '角色横向',
    float_stage_sprite_y: '角色纵向',
    float_stage_mouse_hit: '鼠标碰到 %1',
    float_stage_mouse_dist: '鼠标到 %1 的距离',
    float_stage_mouse_down: '鼠标按下',
    float_stage_mouse_down_on: '鼠标在 %1 上按下',
    float_stage_mouse_down_sprite: '鼠标按下角色 %1',
    float_stage_edgehit: '碰到边缘',
    float_stage_hit_sprite: '碰到角色 %1',
    float_stage_hit_color: '碰到颜色 %1',
    float_stage_hit_colors: '碰到颜色 %1 到 %2',

    // 事件
    float_stage_clone: '克隆自己',
    float_stage_clone_del_all: '删除所有克隆体',
    float_stage_on_clone: '当作为克隆体启动时',
    float_stage_clone_limit: '克隆体上限 %1',
    float_stage_click_flag: '当开始被点击',
    float_stage_click_sprite: '当角色被点击',
    float_stage_click_pause: '当暂停时',
    float_stage_click_stop: '当停止时',
    float_stage_click_key: '当按下 %1 键',
    float_stage_on_code_change: '当 %1 代码改变',
    float_stage_time_trigger: '当计时器 %1',
    float_stage_var_trigger: '当变量 %1 改变',
    float_stage_sendbc: '发送广播 %1',
    float_stage_sendbc_wait: '发送广播 %1 并等待',
    float_stage_onbc: '当接收到广播 %1',
    float_stage_var_display: '显示变量 %1'
});

const HIDDEN_FROM_TOOLBOX = new Set([
    'copper_core_var_compound',
    'copper_core_deref',
    'copper_core_destructure',
    'copper_core_unknown',
    'copper_core_self',
    // The standard Scratch start category already owns these events. Keep the
    // opcodes for old projects, but do not show duplicate hats in the palette.
    'float_stage_click_flag',
    'float_stage_click_sprite',
    'float_stage_on_clone',
    'float_stage_click_key',
    'float_stage_onbc',
    // Argument-taking methods need a proper argument editor before they can be
    // shown; a reporter with only a receiver is not honest UI.
    'copper_method_string_replace',
    'copper_method_string_find',
    'copper_method_string_contains',
    'copper_method_string_starts_with',
    'copper_method_string_ends_with',
    'copper_method_string_substr',
    'copper_method_string_repeat',
    'copper_method_list_push',
    'copper_method_list_insert',
    'copper_method_list_remove',
    'copper_method_list_index_of',
    'copper_method_list_contains',
    'copper_method_list_join',
    'copper_method_list_slice',
    'copper_method_dict_has',
    'copper_method_dict_remove',
    'copper_method_dict_get',
    'copper_method_dict_set'
]);
// Stage extensions are authored in stage.json, but their block names must be
// hand-written: the raw Copper syntax is for script authors, not children.
const STAGE_UI = {
    clear: '清空舞台',
    move: '移动 %1，%2',
    jump: '跳跃',
    rotright: '右转 %1 度',
    rotleft: '左转 %1 度',
    dir: '面向 %1 度',
    gotoxy: '移到横向 %1 纵向 %2',
    setx: '将横向设为 %1',
    sety: '将纵向设为 %1',
    addx: '将横向增加 %1',
    addy: '将纵向增加 %1',
    show: '显示',
    hide: '隐藏',
    setsizepct: '大小设为 %1%',
    addsizepct: '大小增加 %1%',
    setbrightness: '亮度设为 %1',
    setcolor: '颜色设为 %1',
    addcolor: '颜色增加 %1',
    setalpha: '透明度设为 %1',
    switchcost: '换成造型 %1',
    nextcost: '下一个造型',
    prevcost: '上一个造型',
    costnum: '造型编号 %1',
    dirsprite: '面向角色 %1',
    flipx: '水平翻转 %1',
    flipy: '垂直翻转 %1',
    setflipx: '水平翻转',
    setflipy: '垂直翻转',
    flip_mode: '翻转模式 %1',
    pendown: '落笔',
    penup: '抬笔',
    clearpen: '清空画笔',
    pencolor: '画笔颜色设为 %1',
    pensize: '画笔粗细设为 %1',
    stamp: '图章',
    mouse_x: '鼠标横向',
    mouse_y: '鼠标纵向',
    sprite_x: '角色横向',
    sprite_y: '角色纵向',
    mouse_hit: '鼠标碰到 %1',
    mouse_dist: '鼠标到 %1 的距离',
    mouse_down: '鼠标按下',
    mouse_down_on: '鼠标在 %1 上按下',
    mouse_down_sprite: '鼠标按下角色 %1',
    edgehit: '碰到边缘',
    hit_sprite: '碰到角色 %1',
    hit_color: '碰到颜色 %1',
    hit_colors: '碰到颜色 %1 到 %2',
    clone: '克隆自己',
    clone_del_all: '删除所有克隆体',
    on_clone: '当作为克隆体启动时',
    clone_limit: '克隆体上限 %1',
    click_flag: '开始',
    click_sprite: '当角色被点击',
    click_pause: '当暂停时',
    click_stop: '当停止时',
    click_key: '当按下 %1 键',
    on_code_change: '当 %1 代码改变',
    time_trigger: '当计时器 %1',
    var_trigger: '当变量 %1 改变',
    sendbc: '发送广播 %1',
    sendbc_wait: '发送广播 %1 并等待',
    onbc: '当接收到广播 %1',
    var_display: '显示变量 %1'
};

const STAGE_REPORTERS = new Set([
    'mouse_x', 'mouse_y', 'sprite_x', 'sprite_y', 'costnum', 'time_read',
    'mouse_hit', 'mouse_dist', 'mouse_down', 'mouse_down_on', 'mouse_down_sprite',
    'edgehit', 'hit_sprite', 'hit_color', 'hit_colors'
]);

const STAGE_BOOLEANS = new Set([
    'mouse_hit', 'mouse_down', 'mouse_down_on', 'mouse_down_sprite',
    'edgehit', 'hit_sprite', 'hit_color', 'hit_colors'
]);

// Only blocks that genuinely add something beyond the classic Scratch palette
// are appended. The rest stays available for old projects but is not shown twice.
const PALETTE_WHITELIST = new Set([
    'copper_core_break',
    'copper_core_continue',
    'copper_core_try',
    'copper_core_throw',
    'copper_core_print',
    'copper_core_comment',
    'copper_core_group_start',
    'copper_core_time_read',
    'copper_core_time_res',
    'copper_core_import_file',
    'copper_core_import_folder',
    'copper_core_mouse_down_on',
    'copper_core_mouse_down_sprite',
    'copper_op_address',
    'copper_op_deref',
    'copper_op_ptr_write'
]);

blocks.forEach(block => {
    if (block.source === 'function') return;
    if (UI_MESSAGES[block.type]) block.uiMessage = UI_MESSAGES[block.type];
    if (STAGE_UI[block.ast]) block.uiMessage = STAGE_UI[block.ast];
    if (STAGE_REPORTERS.has(block.ast)) {
        block.reporter = true;
        block.hat = false;
        block.body = false;
    }
    if (STAGE_BOOLEANS.has(block.ast)) block.boolean = true;
});


const blockXmlFor = block => {
    const uiMessage = block.uiMessage || block.message;
    const params = block.params || [];
    const inputs = block.inputs || [];
    // Keyword-only constructs ("forever") should not grow a meaningless value slot.
    const visibleParams = uiMessage === block.message ? params :
        params.filter((_, index) => uiMessage.includes(`%${index + 1}`));
    const values = (visibleParams.length ? visibleParams : inputs).map((_, index) => shadowFor(block, index)).join('');
    return values ?
        `        <block type="${block.type}">${values}</block>` :
        `        <block type="${block.type}"></block>`;
};

const functionContentFor = categoryId => {
    const parts = [];
    for (const group of FUNCTION_GROUP_ORDER) {
        const items = blocks
            .filter(block => block.source === 'function' &&
                block.category === categoryId && block.group === group)
            .filter((block, index, list) => list.findIndex(other => other.type === block.type) === index);
        if (!items.length) continue;
        parts.push(`        <label text="${escapeXml(FUNCTION_GROUP_LABEL[group] || group)}"/>`);
        parts.push(...items.map(blockXmlFor));
        parts.push('        <sep gap="18"/>');
    }
    return parts.join('\n');
};

const POINTER_TYPES = new Set(['copper_op_address', 'copper_op_deref', 'copper_op_ptr_write']);
const pointerContentFor = categoryId => {
    if (categoryId !== 'operators') return '';
    const items = blocks
        .filter(block => block.category === 'operators' && POINTER_TYPES.has(block.type))
        .filter((block, index, list) => list.findIndex(other => other.type === block.type) === index);
    if (!items.length) return '';
    return [
        '        <label text="指针"/>',
        ...items.map(blockXmlFor),
        '        <sep gap="18"/>'
    ].join('\n');
};

const categoryXmlParts = CATEGORIES.map(category => {
    const categoryBlocks = blocks.filter(block => block.category === category.id &&
        block.source !== 'function' &&
        !POINTER_TYPES.has(block.type) &&
        PALETTE_WHITELIST.has(block.type) &&
        !HIDDEN_FROM_TOOLBOX.has(block.type))
        .filter((block, index, list) => list.findIndex(other => other.type === block.type) === index);
    const content = [
        categoryBlocks.map(blockXmlFor).join('\n'),
        functionContentFor(category.id),
        pointerContentFor(category.id)
    ].filter(Boolean).join('\n');
    return `    <category name="${escapeXml(category.label)}" id="${category.id}" colour="${category.color}" secondaryColour="${category.secondary}" iconURI="/blocks-media/floatlab/${category.icon}.svg">
${content}
        <sep gap="36"/>
    </category>`;
});
const categoryXml = categoryXmlParts.join('\n');
const categoryXmlById = Object.fromEntries(
    CATEGORIES.map((category, index) => [category.id, categoryXmlParts[index]])
);

const catalogJs = `/* AUTO-GENERATED by tools/gen-copper-blocks.mjs — do not edit by hand. */
const COPPER_CATEGORIES = ${JSON.stringify(CATEGORIES.map(category => ({
    id: category.id,
    label: category.label,
    color: category.color,
    secondary: category.secondary,
    icon: category.icon
})), null, 4)};

const COPPER_BLOCKS = ${JSON.stringify(blocks.map(block => ({
    type: block.type,
    message: block.message,
    uiMessage: block.uiMessage,
    params: block.params || [],
    paramTypes: block.paramTypes || [],
    inputs: block.inputs || [],
    body: block.body,
    reporter: block.reporter,
    boolean: Boolean(block.boolean),
    hat: block.hat,
    category: block.category,
    group: block.group,
    source: block.source,
    ast: block.ast,
    call: block.call,
    method: block.method || null
})), null, 4)};

const COPPER_TOOLBOX_XML = ${JSON.stringify(categoryXml)};

const COPPER_TOOLBOX_XML_BY_CATEGORY = ${JSON.stringify(categoryXmlById, null, 4)};

const defineCopperBlocks = ScratchBlocks => {
    const Blocks = ScratchBlocks.Blocks;
    const colorById = {};
    COPPER_CATEGORIES.forEach(category => {
        colorById[category.id] = category.color;
    });
    COPPER_BLOCKS.forEach(spec => {
        if (Blocks[spec.type]) return;
        Blocks[spec.type] = {
            init () {
                const uiMessage = spec.uiMessage || spec.message;
                const uiPlaceholders = String(uiMessage)
                    .split('%')
                    .slice(1)
                    .map(part => parseInt(part, 10) - 1)
                    .filter(index => index >= 0);
                const useUiMessage = uiMessage !== spec.message;
                const args = [];
                if (spec.params && spec.params.length) {
                    spec.params.forEach((name, index) => {
                        if (useUiMessage && !uiPlaceholders.includes(index)) return;
                        args.push({type: 'input_value', name: \`ARG\${index}\`});
                    });
                }
                if (spec.inputs && spec.inputs.length) {
                    spec.inputs.forEach(name => {
                        args.push({type: 'input_value', name});
                    });
                }
                spec.args = args;
                this.jsonInit({
                    message0: uiMessage,
                    args0: args
                });
                this.setColour(colorById[spec.category] || '#5AB0FF');
                if (spec.body && !spec.hat) {
                    this.appendStatementInput('SUBSTACK');
                }
                if (spec.hat) {
                    this.setPreviousStatement(false);
                    this.setNextStatement(true);
                } else if (spec.reporter) {
                    this.setOutput(true, spec.boolean ? 'Boolean' : null);
                } else {
                    this.setPreviousStatement(true);
                    this.setNextStatement(true);
                }
            }
        };
    });
};

export {
    COPPER_BLOCKS,
    COPPER_CATEGORIES,
    COPPER_TOOLBOX_XML,
    COPPER_TOOLBOX_XML_BY_CATEGORY,
    defineCopperBlocks
};
`;

fs.mkdirSync(path.dirname(outPath), {recursive: true});
fs.writeFileSync(outPath, catalogJs, 'utf8');
console.log(`wrote ${blocks.length} blocks to ${outPath}`);






