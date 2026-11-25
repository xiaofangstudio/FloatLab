/**
 * FloatLab Studio block language.
 *
 * This is intentionally not scratch-blocks. It speaks FloatLab's own `fl_`
 * vocabulary and is themed as one pale, rounded family. The only compatibility
 * boundary is the compiler below, which maps these blocks to Copper.
 */
import {COPPER_BLOCKS} from './catalog.js';

const CATEGORIES = [
    {id: 'start', name: '开始', color: '#DFEDFF', accent: '#C2DCF7', icon: 'start'},
    {id: 'motion', name: '运动', color: '#E4F2FF', accent: '#C4DDF4', icon: 'motion'},
    {id: 'looks', name: '外观', color: '#F1E9FF', accent: '#DDCFF2', icon: 'looks'},
    {id: 'control', name: '控制', color: '#FFF1DA', accent: '#F2D9B6', icon: 'control'},
    {id: 'sensing', name: '侦测', color: '#E3F8F1', accent: '#C0EAD9', icon: 'sensing'},
    {id: 'operators', name: '运算', color: '#EAF8E5', accent: '#CBE9C1', icon: 'operators'},
    {id: 'variables', name: '变量', color: '#FFEBDD', accent: '#F3D0B8', icon: 'variables'},
    {id: 'procedures', name: '函数', color: '#FFE8F0', accent: '#F2C9D7', icon: 'procedures'},
    {id: 'pen', name: '画笔', color: '#E4F8EC', accent: '#C5EBD7', icon: 'pen'}
];

const CATEGORY_BY_ID = {};
CATEGORIES.forEach(category => {
    CATEGORY_BY_ID[category.id] = category;
});

// Catalog names predate the light theme. Keep the mapping in one place.
const CATALOG_CATEGORY = {
    control: 'control',
    data: 'variables',
    procedures: 'procedures',
    operators: 'operators',
    sensing: 'sensing',
    motion: 'motion',
    looks: 'looks',
    pen: 'pen'
};

const NUM = (name, value = '0') => ({name, kind: 'number', value});
const TXT = (name, value = '') => ({name, kind: 'text', value});
const BOOL = (name, value = 'false') => ({name, kind: 'boolean', value});
const DROP = (name, options) => ({name, kind: 'dropdown', options});

const defineBlock = (type, init) => {
    if (!Blockly.Blocks[type]) {
        Blockly.Blocks[type] = {init};
    }
};

const input = (name, kind = 'text', value = '') => {
    const type = kind === 'number' ? 'math_number' : (kind === 'boolean' ? 'logic_boolean' : 'text');
    return {
        type: 'input_value',
        name,
        shadow: {type, field: kind === 'number' ? 'NUM' : (kind === 'boolean' ? 'BOOL' : 'TEXT'), value}
    };
};

const coreBlock = (type, message, inputs = [], extra = {}) => {
    defineBlock(type, function () {
        const args = inputs.map(item => {
            if (item.kind === 'dropdown') {
                return {type: 'field_dropdown', name: item.name, options: item.options};
            }
            return {type: 'input_value', name: item.name};
        });
        const json = {
            message0: message,
            args0: args,
            style: extra.style || `${extra.category || 'motion'}_blocks`,
            tooltip: extra.tooltip || '',
            helpUrl: ''
        };
        if (extra.reporter && inputs.length > 1) json.inputsInline = true;
        if (extra.reporter) {
            json.output = extra.boolean ? 'Boolean' : (extra.output || null);
        } else if (extra.hat) {
            json.nextStatement = null;
        } else {
            json.previousStatement = null;
            json.nextStatement = null;
        }
        this.jsonInit(json);
        if (extra.body) this.appendStatementInput('SUBSTACK');
        if (extra.extraBody) this.appendStatementInput('SUBSTACK2');
    });
};

const reporterBlock = (type, message, inputs = [], extra = {}) => {
    coreBlock(type, message, inputs, Object.assign({}, extra, {reporter: true, statement: false}));
};

const startBlock = (type, message, inputs = []) => {
    defineBlock(type, function () {
        const args = inputs.map(item => item.kind === 'dropdown' ?
            {type: 'field_dropdown', name: item.name, options: item.options} :
            {type: 'input_value', name: item.name});
        this.jsonInit({
            message0: message,
            args0: args,
            style: 'start_blocks',
            nextStatement: null,
            tooltip: ''
        });
    });
};

const defineCore = () => {
    // ── 开始 ──────────────────────────────────────────────────────────────
    startBlock('fl_event_whenflagclicked', '开始');
    startBlock('fl_event_whenkeypressed', '当按下 %1', [DROP('KEY_OPTION', [
        ['空格', 'space'], ['上', 'up'], ['下', 'down'], ['左', 'left'], ['右', 'right'], ['任意键', 'any']
    ])]);
    startBlock('fl_event_whenthisspriteclicked', '当角色被点击');
    startBlock('fl_event_whenstageclicked', '当舞台被点击');
    startBlock('fl_event_whenbroadcastreceived', '当收到 %1', [TXT('MESSAGE', '消息1')]);
    startBlock('fl_control_start_as_clone', '当作为克隆体开始');

    // ── 运动 ──────────────────────────────────────────────────────────────
    coreBlock('fl_motion_movesteps', '移动 %1 步', [NUM('STEPS', '10')], {category: 'motion'});
    coreBlock('fl_motion_turnright', '右转 %1 度', [NUM('DEGREES', '15')], {category: 'motion'});
    coreBlock('fl_motion_turnleft', '左转 %1 度', [NUM('DEGREES', '15')], {category: 'motion'});
    coreBlock('fl_motion_gotoxy', '移到 x: %1 y: %2', [NUM('X', '0'), NUM('Y', '0')], {category: 'motion'});
    coreBlock('fl_motion_glidesecstoxy', '在 %1 秒内滑到 x: %2 y: %3',
        [NUM('SECS', '1'), NUM('X', '0'), NUM('Y', '0')], {category: 'motion'});
    coreBlock('fl_motion_changexby', '将 x 增加 %1', [NUM('DX', '10')], {category: 'motion'});
    coreBlock('fl_motion_setx', '将 x 设为 %1', [NUM('X', '0')], {category: 'motion'});
    coreBlock('fl_motion_changeyby', '将 y 增加 %1', [NUM('DY', '10')], {category: 'motion'});
    coreBlock('fl_motion_sety', '将 y 设为 %1', [NUM('Y', '0')], {category: 'motion'});
    coreBlock('fl_motion_pointindirection', '面向 %1 方向', [NUM('DIRECTION', '90')], {category: 'motion'});
    coreBlock('fl_motion_ifonedgebounce', '碰到边缘就反弹', [], {category: 'motion'});
    coreBlock('fl_motion_setrotationstyle', '将旋转方式设为 %1',
        [DROP('STYLE', [['左右翻转', 'left-right'], ['不旋转', 'don\'t rotate'], ['任意旋转', 'all around']])],
        {category: 'motion'});
    reporterBlock('fl_motion_xposition', 'x 坐标', [], {category: 'motion'});
    reporterBlock('fl_motion_yposition', 'y 坐标', [], {category: 'motion'});
    reporterBlock('fl_motion_direction', '方向', [], {category: 'motion'});

    // ── 外观 ──────────────────────────────────────────────────────────────
    coreBlock('fl_looks_say', '说 %1', [TXT('MESSAGE', '你好')], {category: 'looks'});
    coreBlock('fl_looks_sayforsecs', '说 %1 %2 秒',
        [TXT('MESSAGE', '你好'), NUM('SECS', '2')], {category: 'looks'});
    coreBlock('fl_looks_think', '思考 %1', [TXT('MESSAGE', '嗯…')], {category: 'looks'});
    coreBlock('fl_looks_thinkforsecs', '思考 %1 %2 秒',
        [TXT('MESSAGE', '嗯…'), NUM('SECS', '2')], {category: 'looks'});
    coreBlock('fl_looks_switchcostumeto', '换成 %1 造型', [TXT('COSTUME', '小方')], {category: 'looks'});
    coreBlock('fl_looks_nextcostume', '下一个造型', [], {category: 'looks'});
    coreBlock('fl_looks_switchbackdropto', '换成 %1 背景', [TXT('BACKDROP', '玻璃晨雾')], {category: 'looks'});
    coreBlock('fl_looks_nextbackdrop', '下一个背景', [], {category: 'looks'});
    coreBlock('fl_looks_setsizeto', '将大小设为 %1', [NUM('SIZE', '100')], {category: 'looks'});
    coreBlock('fl_looks_changesizeby', '将大小增加 %1', [NUM('CHANGE', '10')], {category: 'looks'});
    coreBlock('fl_looks_show', '显示', [], {category: 'looks'});
    coreBlock('fl_looks_hide', '隐藏', [], {category: 'looks'});
    coreBlock('fl_looks_seteffectto', '将 %1 特效设定为 %2',
        [DROP('EFFECT', [['颜色', 'color'], ['亮度', 'brightness'], ['虚化', 'ghost'], ['鱼眼', 'fisheye']]), NUM('VALUE', '0')],
        {category: 'looks'});
    coreBlock('fl_looks_changeeffectby', '将 %1 特效增加 %2',
        [DROP('EFFECT', [['颜色', 'color'], ['亮度', 'brightness'], ['虚化', 'ghost'], ['鱼眼', 'fisheye']]), NUM('CHANGE', '10')],
        {category: 'looks'});
    coreBlock('fl_looks_cleargraphiceffects', '清除图形特效', [], {category: 'looks'});
    coreBlock('fl_looks_gotofrontback', '移到 %1',
        [DROP('FRONT_BACK', [['最前面', 'front'], ['最后面', 'back']])], {category: 'looks'});
    coreBlock('fl_looks_goforwardbackwardlayers', '%1 %2 层',
        [DROP('FORWARD_BACKWARD', [['向前', 'forward'], ['向后', 'backward']]), NUM('NUM', '1')], {category: 'looks'});
    reporterBlock('fl_looks_size', '大小', [], {category: 'looks'});
    reporterBlock('fl_looks_costumenumbername', '%1',
        [DROP('NUMBER_NAME', [['造型编号', 'number'], ['造型名称', 'name']])], {category: 'looks'});
    reporterBlock('fl_looks_backdropnumbername', '%1',
        [DROP('NUMBER_NAME', [['背景编号', 'number'], ['背景名称', 'name']])], {category: 'looks'});

    // ── 控制 ──────────────────────────────────────────────────────────────
    coreBlock('fl_control_wait', '等待 %1 秒', [NUM('DURATION', '1')], {category: 'control'});
    coreBlock('fl_control_repeat', '重复 %1 次', [NUM('TIMES', '10')], {category: 'control', body: true});
    coreBlock('fl_control_forever', '一直重复', [], {category: 'control', body: true});
    coreBlock('fl_control_if', '如果 %1', [BOOL('CONDITION', 'true')], {category: 'control', body: true});
    defineBlock('fl_control_if_else', function () {
        this.jsonInit({
            message0: '如果 %1',
            args0: [{type: 'input_value', name: 'CONDITION'}],
            message1: '那么 %1',
            args1: [{type: 'input_statement', name: 'SUBSTACK'}],
            message2: '否则 %1',
            args2: [{type: 'input_statement', name: 'SUBSTACK2'}],
            previousStatement: null,
            nextStatement: null,
            style: 'control_blocks'
        });
    });
    coreBlock('fl_control_wait_until', '等待直到 %1', [BOOL('CONDITION', 'true')], {category: 'control'});
    coreBlock('fl_control_repeat_until', '重复直到 %1', [BOOL('CONDITION', 'true')], {category: 'control', body: true});
    coreBlock('fl_control_stop', '停止', [], {category: 'control'});

    // ── 运算 ──────────────────────────────────────────────────────────────
    coreBlock('fl_operator_add', '%1 + %2', [NUM('NUM1', '0'), NUM('NUM2', '0')],
        {category: 'operators', reporter: true});
    coreBlock('fl_operator_subtract', '%1 - %2', [NUM('NUM1', '0'), NUM('NUM2', '0')],
        {category: 'operators', reporter: true});
    coreBlock('fl_operator_multiply', '%1 * %2', [NUM('NUM1', '1'), NUM('NUM2', '1')],
        {category: 'operators', reporter: true});
    coreBlock('fl_operator_divide', '%1 / %2', [NUM('NUM1', '1'), NUM('NUM2', '1')],
        {category: 'operators', reporter: true});
    coreBlock('fl_operator_mod', '%1 除以 %2 的余数', [NUM('NUM1', '0'), NUM('NUM2', '1')],
        {category: 'operators', reporter: true});
    coreBlock('fl_operator_random', '在 %1 到 %2 之间取随机数', [NUM('FROM', '1'), NUM('TO', '10')],
        {category: 'operators', reporter: true});
    coreBlock('fl_operator_round', '四舍五入 %1', [NUM('NUM', '0')],
        {category: 'operators', reporter: true});
    coreBlock('fl_operator_mathop', '%1 %2',
        [DROP('OPERATOR', [
            ['绝对值', 'abs'], ['向下取整', 'floor'], ['向上取整', 'ceiling'], ['平方根', 'sqrt'],
            ['正弦', 'sin'], ['余弦', 'cos'], ['正切', 'tan'], ['反正弦', 'asin'], ['反余弦', 'acos'],
            ['反正切', 'atan'], ['自然对数', 'ln'], ['以 10 为底的对数', 'log'], ['指数', 'exp']
        ]), NUM('NUM', '0')], {category: 'operators', reporter: true});
    coreBlock('fl_operator_gt', '%1 > %2', [NUM('OPERAND1', '0'), NUM('OPERAND2', '0')],
        {category: 'operators', reporter: true, boolean: true});
    coreBlock('fl_operator_lt', '%1 < %2', [NUM('OPERAND1', '0'), NUM('OPERAND2', '0')],
        {category: 'operators', reporter: true, boolean: true});
    coreBlock('fl_operator_equals', '%1 = %2', [TXT('OPERAND1', ''), TXT('OPERAND2', '')],
        {category: 'operators', reporter: true, boolean: true});
    coreBlock('fl_operator_and', '%1 且 %2', [BOOL('OPERAND1', 'true'), BOOL('OPERAND2', 'true')],
        {category: 'operators', reporter: true, boolean: true});
    coreBlock('fl_operator_or', '%1 或 %2', [BOOL('OPERAND1', 'true'), BOOL('OPERAND2', 'true')],
        {category: 'operators', reporter: true, boolean: true});
    coreBlock('fl_operator_not', '不成立 %1', [BOOL('OPERAND', 'true')],
        {category: 'operators', reporter: true, boolean: true});
    coreBlock('fl_operator_join', '连接 %1 和 %2', [TXT('STRING1', ''), TXT('STRING2', '')],
        {category: 'operators', reporter: true});
    coreBlock('fl_operator_letter_of', '%1 的第 %2 个字符',
        [TXT('STRING', 'hello'), NUM('LETTER', '1')], {category: 'operators', reporter: true});
    coreBlock('fl_operator_length', '%1 的长度', [TXT('STRING', 'hello')],
        {category: 'operators', reporter: true});
    coreBlock('fl_operator_contains', '%1 包含 %2 ?',
        [TXT('STRING1', ''), TXT('STRING2', '')], {category: 'operators', reporter: true, boolean: true});

    // ── 变量 ──────────────────────────────────────────────────────────────
    defineBlock('fl_data_variable', function () {
        this.jsonInit({
            message0: '%1',
            args0: [{type: 'field_variable', name: 'VARIABLE', variable: '变量'}],
            output: null,
            style: 'variables_blocks'
        });
    });
    defineBlock('fl_data_setvariableto', function () {
        this.jsonInit({
            message0: '将 %1 设为 %2',
            args0: [
                {type: 'field_variable', name: 'VARIABLE', variable: '变量'},
                {type: 'input_value', name: 'VALUE'}
            ],
            previousStatement: null,
            nextStatement: null,
            style: 'variables_blocks'
        });
    });
    defineBlock('fl_data_changevariableby', function () {
        this.jsonInit({
            message0: '将 %1 增加 %2',
            args0: [
                {type: 'field_variable', name: 'VARIABLE', variable: '变量'},
                {type: 'input_value', name: 'VALUE'}
            ],
            previousStatement: null,
            nextStatement: null,
            style: 'variables_blocks'
        });
    });
    defineBlock('fl_data_showvariable', function () {
        this.jsonInit({
            message0: '显示变量 %1',
            args0: [{type: 'field_variable', name: 'VARIABLE', variable: '变量'}],
            previousStatement: null, nextStatement: null, style: 'variables_blocks'
        });
    });
    defineBlock('fl_data_hidevariable', function () {
        this.jsonInit({
            message0: '隐藏变量 %1',
            args0: [{type: 'field_variable', name: 'VARIABLE', variable: '变量'}],
            previousStatement: null, nextStatement: null, style: 'variables_blocks'
        });
    });

    // ── 侦测 ──────────────────────────────────────────────────────────────
    coreBlock('fl_sensing_askandwait', '询问 %1 并等待', [TXT('QUESTION', '你叫什么名字？')],
        {category: 'sensing'});
    reporterBlock('fl_sensing_answer', '回答', [], {category: 'sensing'});
    reporterBlock('fl_sensing_keypressed', '按下 %1 ?',
        [DROP('KEY_OPTION', [['空格', 'space'], ['上', 'up'], ['下', 'down'], ['左', 'left'], ['右', 'right'], ['任意键', 'any']])],
        {category: 'sensing', boolean: true});
    reporterBlock('fl_sensing_mousex', '鼠标 x', [], {category: 'sensing'});
    reporterBlock('fl_sensing_mousey', '鼠标 y', [], {category: 'sensing'});
    reporterBlock('fl_sensing_mousedown', '鼠标按下 ?', [], {category: 'sensing', boolean: true});
    reporterBlock('fl_sensing_timer', '计时器', [], {category: 'sensing'});
    coreBlock('fl_sensing_resettimer', '重置计时器', [], {category: 'sensing'});
    reporterBlock('fl_sensing_current', '当前 %1',
        [DROP('CURRENTMENU', [['年', 'YEAR'], ['月', 'MONTH'], ['日', 'DATE'], ['星期', 'DAYOFWEEK'], ['时', 'HOUR'], ['分', 'MINUTE'], ['秒', 'SECOND']])],
        {category: 'sensing'});
    reporterBlock('fl_sensing_dayssince2000', '自 2000 年以来的天数', [], {category: 'sensing'});
    reporterBlock('fl_sensing_username', '用户名', [], {category: 'sensing'});
    reporterBlock('fl_sensing_touchingobject', '碰到鼠标指针 ?', [], {category: 'sensing', boolean: true});
    reporterBlock('fl_sensing_distanceto', '到鼠标指针的距离', [], {category: 'sensing'});

    // ── 函数 ──────────────────────────────────────────────────────────────
    defineBlock('fl_func_def', function () {
        this.jsonInit({
            message0: '定义 %1 参数 %2',
            args0: [
                {type: 'field_input', name: 'NAME', text: '打招呼'},
                {type: 'field_input', name: 'PARAMS', text: '名字'}
            ],
            message1: '做 %1',
            args1: [{type: 'input_statement', name: 'STACK'}],
            style: 'function_def_blocks'
        });
        this.setDeletable(true);
    });
    defineBlock('fl_func_call', function () {
        this.jsonInit({
            message0: '调用 %1 (%2)',
            args0: [
                {type: 'field_input', name: 'NAME', text: '打招呼'},
                {type: 'field_input', name: 'ARGS', text: '小方'}
            ],
            previousStatement: null,
            nextStatement: null,
            style: 'procedures_blocks'
        });
    });
    defineBlock('fl_func_value', function () {
        this.jsonInit({
            message0: '%1 (%2)',
            args0: [
                {type: 'field_input', name: 'NAME', text: '打招呼'},
                {type: 'field_input', name: 'ARGS', text: '小方'}
            ],
            output: null,
            style: 'procedures_blocks'
        });
    });
    defineBlock('fl_func_return', function () {
        this.jsonInit({
            message0: '返回 %1',
            args0: [{type: 'input_value', name: 'VALUE'}],
            previousStatement: null,
            nextStatement: null,
            style: 'procedures_blocks'
        });
    });
    defineBlock('fl_argument_reporter_string_number', function () {
        this.jsonInit({
            message0: '%1',
            args0: [{type: 'field_input', name: 'VALUE', text: '名字'}],
            output: null,
            style: 'procedures_blocks'
        });
    });
    defineBlock('fl_argument_reporter_boolean', function () {
        this.jsonInit({
            message0: '%1',
            args0: [{type: 'field_input', name: 'VALUE', text: '条件'}],
            output: 'Boolean',
            style: 'procedures_blocks'
        });
    });
};

const defineCatalogBlocks = () => {
    const defined = new Set();
    COPPER_BLOCKS.forEach(spec => {
        if (defined.has(spec.type) || Blockly.Blocks[spec.type]) return;
        defined.add(spec.type);
        const category = CATALOG_CATEGORY[spec.category] || 'operators';
        const categoryInfo = CATEGORY_BY_ID[category] || CATEGORY_BY_ID.operators;
        defineBlock(spec.type, function () {
            const uiMessage = spec.uiMessage || spec.message || spec.type;
            const placeholders = [];
            String(uiMessage).replace(/%(\d+)/gu, (match, digit) => {
                const index = Number(digit) - 1;
                if (!placeholders.includes(index)) placeholders.push(index);
                return match;
            });
            const maxIndex = placeholders.reduce((max, index) => Math.max(max, index), -1);
            const args = [];
            for (let index = 0; index <= maxIndex; index += 1) {
                args.push({type: 'input_value', name: catalogInputName(spec, index)});
            }
            const json = {
                message0: uiMessage,
                args0: args,
                style: `${category}_blocks`,
                tooltip: spec.message || '',
                helpUrl: ''
            };
            if (spec.reporter && args.length > 1) json.inputsInline = true;
            if (spec.reporter) {
                json.output = spec.boolean ? 'Boolean' : null;
            } else {
                json.previousStatement = null;
                json.nextStatement = null;
            }
            this.jsonInit(json);
            if (spec.body && !spec.reporter) this.appendStatementInput('SUBSTACK');
            // A glance-readable marker for catalog function blocks. It stays a
            // normal block; the marker is only a colour accent in the DOM.
            this.__floatCategory = categoryInfo.id;
        });
    });
};

const catalogInputName = (spec, index) => (spec.inputs && spec.inputs[index]) || `ARG${index}`;

const defaultShadowFor = (spec, index) => {
    const type = (spec.paramTypes && spec.paramTypes[index]) || 'any';
    if (type === 'number' || type === 'list') return `<shadow type="math_number"><field name="NUM">0</field></shadow>`;
    if (type === 'boolean') return '<shadow type="logic_boolean"><field name="BOOL">TRUE</field></shadow>';
    return '<shadow type="text"><field name="TEXT"></field></shadow>';
};

const coreShadows = (inputDef) => {
    if (!inputDef || inputDef.kind === 'dropdown') return '';
    if (!inputDef.kind) return '';
    if (inputDef.kind === 'number') {
        return `<value name="${inputDef.name}"><shadow type="math_number"><field name="NUM">${inputDef.value || '0'}</field></shadow></value>`;
    }
    if (inputDef.kind === 'boolean') {
        return `<value name="${inputDef.name}"><shadow type="logic_boolean"><field name="BOOL">${String(inputDef.value || 'false').toUpperCase()}</field></shadow></value>`;
    }
    return `<value name="${inputDef.name}"><shadow type="text"><field name="TEXT">${String(inputDef.value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</field></shadow></value>`;
};

const coreToolboxBlock = (type, inputDefs = []) => {
    let xml = `<block type="${type}">`;
    inputDefs.forEach(item => {
        xml += coreShadows(item);
    });
    xml += '</block>';
    return xml;
};

const catalogToolboxBlock = spec => {
    let xml = `<block type="${spec.type}">`;
    const uiMessage = spec.uiMessage || spec.message || '';
    const indexes = [];
    String(uiMessage).replace(/%(\d+)/gu, (match, digit) => {
        const index = Number(digit) - 1;
        if (!indexes.includes(index)) indexes.push(index);
        return match;
    });
    indexes.forEach(index => {
        const name = catalogInputName(spec, index);
        xml += `<value name="${name}">${defaultShadowFor(spec, index)}</value>`;
    });
    xml += '</block>';
    return xml;
};

const buildToolbox = () => {
    const categories = [
        {id: 'start', name: '开始', blocks: [
            ['fl_event_whenflagclicked', []],
            ['fl_event_whenkeypressed', [DROP('KEY_OPTION', [['空格', 'space'], ['上', 'up'], ['下', 'down'], ['左', 'left'], ['右', 'right'], ['任意键', 'any']])]],
            ['fl_event_whenthisspriteclicked', []],
            ['fl_event_whenstageclicked', []],
            ['fl_event_whenbroadcastreceived', [TXT('MESSAGE', '消息1')]],
            ['fl_control_start_as_clone', []]
        ]},
        {id: 'motion', name: '运动', blocks: [
            ['fl_motion_movesteps', [NUM('STEPS', '10')]],
            ['fl_motion_turnright', [NUM('DEGREES', '15')]],
            ['fl_motion_turnleft', [NUM('DEGREES', '15')]],
            ['fl_motion_gotoxy', [NUM('X', '100'), NUM('Y', '50')]],
            ['fl_motion_glidesecstoxy', [NUM('SECS', '1'), NUM('X', '100'), NUM('Y', '50')]],
            ['fl_motion_changexby', [NUM('DX', '10')]],
            ['fl_motion_setx', [NUM('X', '0')]],
            ['fl_motion_changeyby', [NUM('DY', '10')]],
            ['fl_motion_sety', [NUM('Y', '0')]],
            ['fl_motion_pointindirection', [NUM('DIRECTION', '90')]],
            ['fl_motion_ifonedgebounce', []],
            ['fl_motion_setrotationstyle', [DROP('STYLE', [['左右翻转', 'left-right'], ['不旋转', 'don\'t rotate'], ['任意旋转', 'all around']])]],
            ['fl_motion_xposition', []],
            ['fl_motion_yposition', []],
            ['fl_motion_direction', []]
        ]},
        {id: 'looks', name: '外观', blocks: [
            ['fl_looks_say', [TXT('MESSAGE', '你好')]],
            ['fl_looks_sayforsecs', [TXT('MESSAGE', '你好'), NUM('SECS', '2')]],
            ['fl_looks_think', [TXT('MESSAGE', '嗯…')]],
            ['fl_looks_thinkforsecs', [TXT('MESSAGE', '嗯…'), NUM('SECS', '2')]],
            ['fl_looks_switchcostumeto', [TXT('COSTUME', '小方')]],
            ['fl_looks_nextcostume', []],
            ['fl_looks_switchbackdropto', [TXT('BACKDROP', '玻璃晨雾')]],
            ['fl_looks_nextbackdrop', []],
            ['fl_looks_setsizeto', [NUM('SIZE', '100')]],
            ['fl_looks_changesizeby', [NUM('CHANGE', '10')]],
            ['fl_looks_show', []],
            ['fl_looks_hide', []],
            ['fl_looks_seteffectto', [DROP('EFFECT', [['颜色', 'color'], ['亮度', 'brightness'], ['虚化', 'ghost'], ['鱼眼', 'fisheye']]), NUM('VALUE', '0')]],
            ['fl_looks_changeeffectby', [DROP('EFFECT', [['颜色', 'color'], ['亮度', 'brightness'], ['虚化', 'ghost'], ['鱼眼', 'fisheye']]), NUM('CHANGE', '10')]],
            ['fl_looks_cleargraphiceffects', []],
            ['fl_looks_gotofrontback', [DROP('FRONT_BACK', [['最前面', 'front'], ['最后面', 'back']])]],
            ['fl_looks_goforwardbackwardlayers', [DROP('FORWARD_BACKWARD', [['向前', 'forward'], ['向后', 'backward']]), NUM('NUM', '1')]],
            ['fl_looks_size', []],
            ['fl_looks_costumenumbername', [DROP('NUMBER_NAME', [['造型编号', 'number'], ['造型名称', 'name']])]],
            ['fl_looks_backdropnumbername', [DROP('NUMBER_NAME', [['背景编号', 'number'], ['背景名称', 'name']])]]
        ]},
        {id: 'control', name: '控制', blocks: [
            ['fl_control_wait', [NUM('DURATION', '1')]],
            ['fl_control_repeat', [NUM('TIMES', '10')]],
            ['fl_control_forever', []],
            ['fl_control_if', [BOOL('CONDITION', 'true')]],
            ['fl_control_if_else', [BOOL('CONDITION', 'true')]],
            ['fl_control_wait_until', [BOOL('CONDITION', 'true')]],
            ['fl_control_repeat_until', [BOOL('CONDITION', 'true')]],
            ['fl_control_stop', []]
        ]},
        {id: 'sensing', name: '侦测', blocks: [
            ['fl_sensing_askandwait', [TXT('QUESTION', '你叫什么名字？')]],
            ['fl_sensing_answer', []],
            ['fl_sensing_keypressed', [DROP('KEY_OPTION', [['空格', 'space'], ['上', 'up'], ['下', 'down'], ['左', 'left'], ['右', 'right'], ['任意键', 'any']])]],
            ['fl_sensing_mousex', []],
            ['fl_sensing_mousey', []],
            ['fl_sensing_mousedown', []],
            ['fl_sensing_timer', []],
            ['fl_sensing_resettimer', []],
            ['fl_sensing_current', [DROP('CURRENTMENU', [['年', 'YEAR'], ['月', 'MONTH'], ['日', 'DATE'], ['星期', 'DAYOFWEEK'], ['时', 'HOUR'], ['分', 'MINUTE'], ['秒', 'SECOND']])]],
            ['fl_sensing_dayssince2000', []],
            ['fl_sensing_username', []],
            ['fl_sensing_touchingobject', []],
            ['fl_sensing_distanceto', []]
        ]},
        {id: 'operators', name: '运算', blocks: [
            ['fl_operator_add', [NUM('NUM1', '0'), NUM('NUM2', '0')]],
            ['fl_operator_subtract', [NUM('NUM1', '0'), NUM('NUM2', '0')]],
            ['fl_operator_multiply', [NUM('NUM1', '1'), NUM('NUM2', '1')]],
            ['fl_operator_divide', [NUM('NUM1', '1'), NUM('NUM2', '1')]],
            ['fl_operator_mod', [NUM('NUM1', '0'), NUM('NUM2', '1')]],
            ['fl_operator_random', [NUM('FROM', '1'), NUM('TO', '10')]],
            ['fl_operator_round', [NUM('NUM', '0')]],
            ['fl_operator_mathop', [DROP('OPERATOR', [['绝对值', 'abs'], ['向下取整', 'floor'], ['向上取整', 'ceiling'], ['平方根', 'sqrt'], ['正弦', 'sin'], ['余弦', 'cos'], ['正切', 'tan']]), NUM('NUM', '0')]],
            ['fl_operator_gt', [NUM('OPERAND1', '0'), NUM('OPERAND2', '0')]],
            ['fl_operator_lt', [NUM('OPERAND1', '0'), NUM('OPERAND2', '0')]],
            ['fl_operator_equals', [TXT('OPERAND1', ''), TXT('OPERAND2', '')]],
            ['fl_operator_and', [BOOL('OPERAND1', 'true'), BOOL('OPERAND2', 'true')]],
            ['fl_operator_or', [BOOL('OPERAND1', 'true'), BOOL('OPERAND2', 'true')]],
            ['fl_operator_not', [BOOL('OPERAND', 'true')]],
            ['fl_operator_join', [TXT('STRING1', ''), TXT('STRING2', '')]],
            ['fl_operator_letter_of', [TXT('STRING', 'hello'), NUM('LETTER', '1')]],
            ['fl_operator_length', [TXT('STRING', 'hello')]],
            ['fl_operator_contains', [TXT('STRING1', ''), TXT('STRING2', '')]]
        ]},
        {id: 'variables', name: '变量', blocks: [
            ['fl_data_variable', []],
            ['fl_data_setvariableto', []],
            ['fl_data_changevariableby', []],
            ['fl_data_showvariable', []],
            ['fl_data_hidevariable', []]
        ]},
        {id: 'procedures', name: '函数', blocks: [
            ['fl_func_def', []],
            ['fl_func_call', []],
            ['fl_func_value', []],
            ['fl_func_return', []],
            ['fl_argument_reporter_string_number', []],
            ['fl_argument_reporter_boolean', []]
        ]},
        {id: 'pen', name: '画笔', blocks: []}
    ];

    const byCategory = {};
    COPPER_BLOCKS.forEach(spec => {
        const category = CATALOG_CATEGORY[spec.category] || 'operators';
        if (!byCategory[category]) byCategory[category] = [];
        byCategory[category].push(spec);
    });

    let xml = '<xml xmlns="https://developers.google.com/blockly/xml">';
    categories.forEach(category => {
        const info = CATEGORY_BY_ID[category.id] || category;
        xml += `<category name="${category.name}" id="${category.id}" colour="${info.color}">`;
        category.blocks.forEach(([type, inputs]) => {
            xml += coreToolboxBlock(type, inputs);
        });
        const catalogBlocks = byCategory[category.id] || [];
        catalogBlocks.forEach(spec => {
            xml += catalogToolboxBlock(spec);
        });
        xml += '</category>';
    });
    xml += '</xml>';
    return xml;
};

const createTheme = () => {
    // One unified pale block family. Categories are distinguished by their
    // sidebar labels and by the editor's voice, not by Scratch-category
    // colours. Every block is a near-white rounded card.
    const PALE_CARD = {
        colourPrimary: '#F7FBFE',
        colourSecondary: '#EEF6FB',
        colourTertiary: '#D9E8F2'
    };
    const blockStyles = {};
    CATEGORIES.forEach(category => {
        blockStyles[`${category.id}_blocks`] = {...PALE_CARD};
    });
    blockStyles.math_blocks = {...PALE_CARD};
    blockStyles.text_blocks = {...PALE_CARD};
    blockStyles.logic_blocks = {...PALE_CARD};
    blockStyles.variable_blocks = {...PALE_CARD};
    blockStyles.loop_blocks = {...PALE_CARD};
    blockStyles.procedure_blocks = {...PALE_CARD};
    blockStyles.hat_blocks = {...PALE_CARD};
    blockStyles.start_blocks = {...PALE_CARD};
    blockStyles.function_def_blocks = {...PALE_CARD};
    const theme = Blockly.Theme.defineTheme('floatlab', {
        base: Blockly.Themes.Classic,
        blockStyles,
        categoryStyles: {},
        componentStyles: {
            workspaceBackgroundColour: '#F7FBFD',
            toolboxBackgroundColour: '#F1F7FB',
            toolboxForegroundColour: '#244357',
            flyoutBackgroundColour: '#FCFEFF',
            flyoutForegroundColour: '#244357',
            flyoutOpacity: 0.98,
            scrollbarColour: '#C9DEEB',
            scrollbarOpacity: 0.34,
            insertionMarkerColour: '#86B9D2',
            insertionMarkerOpacity: 0.32,
            cursorColour: '#6AA9C8'
        },
        fontStyle: {
            family: '"Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif',
            weight: '600',
            size: 13
        },
        startHats: false
    });
    return theme;
};

const installBlocks = () => {
    // Built-in text block in classic Blockly carries decorative quote images.
    // FloatLab uses a clean rounded text chip instead; the field name stays
    // TEXT so existing XML, shadows and the compiler keep working.
    Blockly.Blocks.text = {
        init() {
            this.jsonInit({
                message0: '%1',
                args0: [{type: 'field_input', name: 'TEXT', text: ''}],
                output: 'String',
                style: 'text_blocks',
                tooltip: '',
                helpUrl: ''
            });
        }
    };
    defineCore();
    defineCatalogBlocks();
};

export {
    CATEGORIES,
    CATEGORY_BY_ID,
    installBlocks,
    buildToolbox,
    createTheme
};
