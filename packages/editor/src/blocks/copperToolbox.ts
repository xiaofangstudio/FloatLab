/**
 * FloatLab 积木栏（Copper 原生优先）。
 *
 * 规则：Scratch 只保留「必须由宿主触发」的入口（当…）和 Copper 里没有的游戏引擎动作
 * （运动 / 外观 / 侦测）。其余凡是 Copper 自带能力的（流程、数学、文本、类型、字典、
 * 变量、列表、函数），一律用 Copper 的原生积木，按能力归到各自的分类里。
 */

import {STDLIB_SPECS, stdBlockType, type StdSpec} from './copperStdlib';
import {proxyBlockXml} from './paletteProxy';

export interface CopperToolboxOptions {
    isStage: boolean;
    costumeName: string;
    backdropName: string;
}

const esc = (s: string): string => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const num = (name: string, value: number | string, type = 'math_number'): string =>
    `<value name="${name}"><shadow type="${type}"><field name="NUM">${value}</field></shadow></value>`;

const text = (name: string, value = ''): string =>
    `<value name="${name}"><shadow type="text"><field name="TEXT">${esc(value)}</field></shadow></value>`;

const block = (type: string, body = ''): string =>
    body ? `<block type="${type}">${body}</block>` : `<block type="${type}"/>`;

/** 积木栏里过长的积木：只放「短名 …」纯文字替身，拖出来还原完整积木。 */
const proxy = (kind: 'stmt' | 'out', label: string, colour: string, realXml: string): string =>
    proxyBlockXml(kind, label, colour, realXml);
const proxyBlock = (kind: 'stmt' | 'out', label: string, colour: string, type: string, body = ''): string =>
    proxy(kind, label, colour, block(type, body));

const textWidth = (s: string): number => {
    let w = 0;
    for (const ch of s) {
        w += ch.charCodeAt(0) > 255 ? 11.5 : 6.2;
    }
    return w;
};

/** 估算单行长积木宽度：超过积木栏宽度就换成摘要替身。 */
const stdWidth = (spec: StdSpec): number => {
    let w = 16 + textWidth(spec.zh);
    for (const [label] of spec.args ?? []) {
        w += 10 + textWidth(`[${label}]`) + 34;
    }
    return w;
};

const isLongSpec = (spec: StdSpec): boolean => {
    const args = spec.args ?? [];
    return args.length >= 3 || stdWidth(spec) > 225;
};

const sep = '<sep gap="36"/>';

function eventsCategory(isStage: boolean): string {
    return `
    <category name="当…" id="events" colour="#2E7CF6" secondaryColour="#1F6BEB">
        ${block('copper_event_when_flag')}
        ${block('copper_event_when_key')}
        ${isStage ? block('copper_event_when_stage_click') : block('copper_event_when_sprite_click')}
        ${sep}
        ${block('copper_event_when_broadcast')}
        ${block('copper_event_broadcast', `<value name="BROADCAST_INPUT"><shadow type="event_broadcast_menu"></shadow></value>`)}
        ${block('copper_event_broadcast_wait', `<value name="BROADCAST_INPUT"><shadow type="event_broadcast_menu"></shadow></value>`)}
    </category>`;
}

function flowCategory(): string {
    return `
    <category name="流程" id="control" colour="#4A6CF7" secondaryColour="#3557D6">
        ${block('copper_if')}
        ${sep}
        ${block('copper_while')}
        ${block('copper_until')}
        ${block('copper_repeat', num('TIMES', 10))}
        ${block('copper_forever')}
        ${block('copper_for', `<field name="VARIABLE">i</field>${num('FROM', 1, 'math_whole_number')}${num('TO', 10, 'math_whole_number')}${num('STEP', 1, 'math_whole_number')}`)}
        ${sep}
        ${proxyBlock('stmt', '匹配 …', '#4A6CF7', 'copper_switch', text('MATCH', '') + text('CASE1', '') + text('CASE2', '') + text('CASE3', ''))}
        ${block('copper_forin', text('LIST', '') + `<field name="VARIABLE">item</field>`)}
        ${block('copper_forin_dict', text('DICT', '') + `<field name="VARIABLE">key</field>`)}
        ${sep}
        ${block('copper_break')}
        ${block('copper_continue')}
        ${sep}
        ${block('copper_wait', num('DURATION', 1, 'math_positive_number'))}
        ${block('copper_wait_until')}
        ${block('copper_stop')}
    </category>`;
}

function screenCategory(): string {
    return `
    <category name="屏幕" id="screens" colour="#2E7CF6" secondaryColour="#4A6CF7">
        ${block('copper_screen_when_switch')}
        ${sep}
        ${block('copper_screen_switch', num('SCENE', 1, 'math_whole_number'))}
        ${block('copper_screen_is_current', num('SCENE', 1, 'math_whole_number'))}
    </category>`;
}

function commentCategory(): string {
    return `
    <category name="注释" id="comment" colour="#64748B" secondaryColour="#475569">
        ${block('copper_comment', '<field name="TEXT">在这里写注释</field>')}
    </category>`;
}

function motionCategory(isStage: boolean): string {
    if (isStage) {
        return `
    <category name="运动" id="motion" colour="#E5484D" secondaryColour="#C93A40">
        <label text="舞台没有运动积木"></label>
    </category>`;
    }
    return `
    <category name="运动" id="motion" colour="#E5484D" secondaryColour="#C93A40">
        ${block('copper_motion_move', num('STEPS', 10))}
        ${block('copper_motion_turn_right', num('DEGREES', 15))}
        ${block('copper_motion_turn_left', num('DEGREES', 15))}
        ${block('copper_motion_point', `<value name="DIRECTION"><shadow type="math_angle"><field name="NUM">90</field></shadow></value>`)}
        ${block('copper_motion_point_towards', `<value name="TOWARDS"><shadow type="motion_pointtowards_menu"></shadow></value>`)}
        ${sep}
        ${block('copper_motion_goto_xy', num('X', 0) + num('Y', 0))}
        ${block('copper_motion_goto', `<value name="TO"><shadow type="motion_goto_menu"></shadow></value>`)}
        ${block('copper_motion_glide_to', num('SECS', 1, 'math_positive_number') + `<value name="TO"><shadow type="motion_glideto_menu"></shadow></value>`)}
        ${proxyBlock('stmt', '滑行到坐标 …', '#E5484D', 'copper_motion_glide_xy', num('SECS', 1, 'math_positive_number') + num('X', 0) + num('Y', 0))}
        ${sep}
        ${block('copper_motion_set_x', num('X', 0))}
        ${block('copper_motion_change_x', num('DX', 10))}
        ${block('copper_motion_set_y', num('Y', 0))}
        ${block('copper_motion_change_y', num('DY', 10))}
        ${sep}
        ${block('copper_motion_bounce')}
        ${block('copper_motion_rotation_style')}
        ${sep}
        ${block('copper_motion_x')}
        ${block('copper_motion_y')}
        ${block('copper_motion_direction')}
    </category>`;
}

function looksCategory(opts: CopperToolboxOptions): string {
    const costume = esc(opts.costumeName);
    const backdrop = esc(opts.backdropName);
    return `
    <category name="外观" id="looks" colour="#8E5CF0" secondaryColour="#7449D6">
        ${block('copper_looks_say', text('MESSAGE', '你好！'))}
        ${block('copper_looks_say_for', text('MESSAGE', '你好！') + num('SECS', 2, 'math_positive_number'))}
        ${block('copper_looks_think', text('MESSAGE', '嗯…'))}
        ${block('copper_looks_think_for', text('MESSAGE', '嗯…') + num('SECS', 2, 'math_positive_number'))}
        ${sep}
        ${block('copper_looks_show')}
        ${block('copper_looks_hide')}
        ${sep}
        ${block('copper_looks_switch_costume', `<value name="COSTUME"><shadow type="looks_costume"><field name="COSTUME">${costume}</field></shadow></value>`)}
        ${block('copper_looks_next_costume')}
        ${block('copper_looks_switch_backdrop', `<value name="BACKDROP"><shadow type="looks_backdrops"><field name="BACKDROP">${backdrop}</field></shadow></value>`)}
        ${block('copper_looks_next_backdrop')}
        ${sep}
        ${block('copper_looks_set_size', num('SIZE', 100))}
        ${block('copper_looks_change_size', num('CHANGE', 10))}
        ${sep}
        ${block('copper_looks_set_effect', num('VALUE', 0))}
        ${block('copper_looks_change_effect', num('CHANGE', 25))}
        ${block('copper_looks_clear_effects')}
        ${sep}
        ${block('copper_looks_layer')}
        ${block('copper_looks_layer_by', num('NUM', 1, 'math_integer'))}
        ${sep}
        ${block('copper_looks_costume_info')}
        ${block('copper_looks_size')}
    </category>`;
}

function sensingCategory(): string {
    return `
    <category name="侦测" id="sensing" colour="#0891B2" secondaryColour="#0891B2">
        ${block('copper_sense_key', `<value name="KEY_OPTION"><shadow type="sensing_keyoptions"><field name="KEY_OPTION">space</field></shadow></value>`)}
        ${sep}
        ${block('copper_sense_timer')}
        ${block('copper_sense_reset_timer')}
    </category>`;
}

function mathCategory(extra = ''): string {
    return `
    <category name="数学" id="operators" colour="#169C57" secondaryColour="#117A44">
        ${block('copper_add', num('NUM1', 1) + num('NUM2', 1))}
        ${block('copper_subtract', num('NUM1', 1) + num('NUM2', 1))}
        ${block('copper_multiply', num('NUM1', 2) + num('NUM2', 2))}
        ${block('copper_divide', num('NUM1', 2) + num('NUM2', 2))}
        ${block('copper_mod', num('NUM1', 5) + num('NUM2', 2))}
        ${block('copper_round', num('NUM', 0))}
        ${sep}
        ${block('copper_mathop', `<field name="OPERATOR">abs</field>${num('NUM', 0)}`)}
        ${block('copper_pow', num('A', 2) + num('B', 10))}
        ${block('copper_sqrt', num('VALUE', 9))}
        ${block('copper_abs', num('VALUE', 0))}
        ${block('copper_floor', num('VALUE', 0))}
        ${block('copper_ceil', num('VALUE', 0))}
        ${block('copper_atan2', num('Y', 0) + num('X', 0))}
        ${block('copper_log', num('VALUE', 1))}
        ${block('copper_pi')}
        ${block('copper_min', text('A', '') + text('B', ''))}
        ${block('copper_max', text('A', '') + text('B', ''))}
        ${sep}
        ${block('copper_random', num('FROM', 1) + num('TO', 10, 'math_integer'))}
        ${sep}
        ${block('copper_gt', text('OPERAND1', '') + text('OPERAND2', ''))}
        ${block('copper_lt', text('OPERAND1', '') + text('OPERAND2', ''))}
        ${block('copper_equals', text('OPERAND1', '') + text('OPERAND2', ''))}
        ${block('copper_and')}
        ${block('copper_or')}
        ${block('copper_not')}
        ${extra ? sep + '\n        ' + extra : ''}
    </category>`;
}

function textCategory(): string {
    return `
    <category name="文本" id="text" colour="#0D9488" secondaryColour="#0F766E">
        ${block('copper_join', text('STRING1', '苹果') + text('STRING2', '香蕉'))}
        ${block('copper_letter_of', num('LETTER', 1, 'math_whole_number') + text('STRING', '苹果'))}
        ${block('copper_length', text('STRING', '苹果'))}
        ${block('copper_contains', text('STRING1', '苹果') + text('STRING2', '苹果'))}
        ${sep}
        ${block('copper_str_upper', text('VALUE', ''))}
        ${block('copper_str_lower', text('VALUE', ''))}
        ${block('copper_str_trim', text('VALUE', ''))}
        ${block('copper_str_split', text('VALUE', '') + text('SEP', ','))}
        ${block('copper_str_indexof', text('VALUE', '') + text('NEEDLE', ''))}
        ${proxyBlock('out', '取文本片段 …', '#0D9488', 'copper_str_substr', text('VALUE', '') + num('START', 1) + num('LEN', 2))}
        ${sep}
        ${block('copper_starts_with', text('STRING1', '') + text('STRING2', ''))}
        ${block('copper_ends_with', text('STRING1', '') + text('STRING2', ''))}
        ${proxyBlock('out', '替换文本 …', '#0D9488', 'copper_replace', text('STRING1', '') + text('STRING2', '') + text('STRING3', ''))}
        ${block('copper_str_repeat', text('VALUE', '') + num('TIMES', 2))}
        ${block('copper_str_chars', text('VALUE', ''))}
        ${block('copper_text_to_int', text('VALUE', '0'))}
        ${block('copper_text_to_float', text('VALUE', '0'))}
    </category>`;
}

function typeCategory(): string {
    return `
    <category name="类型" id="types" colour="#0891B2" secondaryColour="#0891B2">
        ${block('copper_type_of', text('VALUE', ''))}
        ${sep}
        ${block('copper_to_int', num('VALUE', 0))}
        ${block('copper_to_float', num('VALUE', 0))}
        ${block('copper_to_str', num('VALUE', 0))}
        ${block('copper_to_bool', num('VALUE', 0))}
    </category>`;
}

function dictCategory(): string {
    return `
    <category name="字典" id="dicts" colour="#0891B2" secondaryColour="#0891B2">
        ${block('copper_dict_new')}
        ${sep}
        ${block('copper_dict_get', text('DICT', '') + text('KEY', ''))}
        ${block('copper_dict_set', text('DICT', '') + text('KEY', '') + text('VALUE', ''))}
        ${block('copper_dict_delete', text('DICT', '') + text('KEY', ''))}
        ${sep}
        ${block('copper_dict_has', text('DICT', '') + text('KEY', ''))}
        ${block('copper_dict_keys', text('DICT', ''))}
        ${block('copper_dict_values', text('DICT', ''))}
        ${block('copper_dict_len', text('DICT', ''))}
    </category>`;
}

function pointerCategory(): string {
    return `
    <category name="指针" id="pointers" colour="#9457E8" secondaryColour="#7449D6">
        ${block('copper_ptr_alloc', text('VALUE', ''))}
        ${block('copper_ptr_get', text('PTR', ''))}
        ${block('copper_ptr_set', text('PTR', '') + text('VALUE', ''))}
        ${block('copper_ptr_offset', text('PTR', '') + num('OFFSET', 1))}
        ${block('copper_ptr_free', text('PTR', ''))}
    </category>`;
}

function classCategory(): string {
    return `
    <category name="类" id="classes" colour="#9457E8" secondaryColour="#7449D6">
        ${block('copper_class_def')}
        ${block('copper_class_field', `<value name="VALUE"><shadow type="text"><field name="TEXT">100</field></shadow></value>`)}
        ${block('copper_method_def')}
        ${sep}
        ${proxyBlock('out', '新建对象 …', '#9457E8', 'copper_class_new')}
        ${block('copper_field_get', text('OBJECT', '') + `<field name="FIELD">hp</field>`)}
        ${block('copper_field_set', text('OBJECT', '') + `<field name="FIELD">hp</field>` + text('VALUE', ''))}
        ${proxyBlock('stmt', '对象调方法 …', '#9457E8', 'copper_method_do', text('OBJECT', '') + `<field name="METHOD">jump</field>`)}
        ${proxyBlock('out', '调用方法 …', '#9457E8', 'copper_method_call', text('OBJECT', '') + `<field name="METHOD">jump</field>`)}
        ${sep}
        ${block('copper_self')}
        ${block('copper_self_get', `<field name="FIELD">hp</field>`)}
        ${block('copper_self_set', `<field name="FIELD">hp</field>` + text('VALUE', ''))}
        ${proxyBlock('out', '调用自己的方法 …', '#9457E8', 'copper_self_call', `<field name="METHOD">jump</field>`)}
        ${block('copper_param', `<field name="NAME">x</field>`)}
        ${block('copper_return', text('VALUE', ''))}
        ${proxyBlock('stmt', '父类构造 …', '#9457E8', 'copper_super')}
    </category>`;
}

function sequenceCategory(): string {
    return `
    <category name="列表运算" id="listops" colour="#E2622A" secondaryColour="#C24E1D">
        ${block('copper_range', num('FROM', 1) + num('TO', 10))}
        ${sep}
        ${block('copper_list_len', text('LIST', ''))}
        ${block('copper_list_sum', text('LIST', ''))}
        ${block('copper_list_join', text('LIST', '') + text('SEP', ','))}
        ${block('copper_list_first', text('LIST', ''))}
        ${block('copper_list_item', text('LIST', '') + num('INDEX', 0))}
        ${proxyBlock('out', '列表切片 …', '#E2622A', 'copper_list_slice', text('LIST', '') + num('START', 0) + num('END', 2))}
        ${block('copper_list_contains2', text('LIST', '') + text('ITEM', ''))}
        ${block('copper_list_indexof', text('LIST', '') + text('ITEM', ''))}
    </category>`;
}

function higherOrderCategory(): string {
    return `
    <category name="高阶函数" id="higherorder" colour="#D9488F" secondaryColour="#B8326F">
        ${block('copper_fn_lambda', `<field name="PARAM">x</field>` + text('BODY', ''))}
        ${block('copper_fn_apply', text('FN', '') + text('ARG', ''))}
        ${sep}
        ${proxyBlock('out', '映射 …', '#D9488F', 'copper_list_map', text('LIST', '') + `<field name="VARIABLE">item</field>` + text('BODY', ''))}
        ${proxyBlock('out', '筛选 …', '#D9488F', 'copper_list_filter', text('LIST', '') + `<field name="VARIABLE">item</field>` + text('BODY', ''))}
        ${proxyBlock('out', '归约 …', '#D9488F', 'copper_list_reduce', text('LIST', '') + `<field name="VARIABLE">item</field><field name="ACC">acc</field>` + text('INIT', '') + text('BODY', ''))}
    </category>`;
}

const isNumberLiteral = (s: string): boolean => /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s.trim());

const stdBlock = (spec: StdSpec): string => {
    const type = stdBlockType(spec);
    const body = (spec.args ?? []).map(([, fallback], i) => {
        const name = `ARG${i + 1}`;
        if (isNumberLiteral(fallback)) {
            return num(name, fallback);
        }
        return text(name, fallback === '""' ? '' : fallback);
    }).join('');
    if (isLongSpec(spec)) {
        return proxy(spec.stmt ? 'stmt' : 'out', `${spec.zh} …`, spec.color, block(type, body));
    }
    return block(type, body);
};

const stdCategory = (id: string, label: string, colour: string, cats: string[]): string => {
    const specs = STDLIB_SPECS.filter((s) => cats.includes(s.cat));
    return `<category name="${esc(label)}" id="${id}" colour="${colour}" secondaryColour="${colour}">
        ${specs.map(stdBlock).join('\n        ')}
    </category>`;
};

export function buildCopperToolboxXml(opts: CopperToolboxOptions): string {
    const mathStd = STDLIB_SPECS.filter((s) => s.cat === 'std-math').map(stdBlock).join('\n        ');
    return `<xml style="display: none">
    ${eventsCategory(opts.isStage)}
    ${sep}
    ${flowCategory()}
    ${sep}
    ${screenCategory()}
    ${sep}
    ${commentCategory()}
    ${sep}
    ${motionCategory(opts.isStage)}
    ${sep}
    ${looksCategory(opts)}
    ${sep}
    ${sensingCategory()}
    ${sep}
    ${mathCategory(mathStd)}
    ${sep}
    ${textCategory()}
    ${sep}
    ${stdCategory('std-re', '正则', '#9457E8', ['std-re'])}
    ${sep}
    ${stdCategory('std-data', '数据', '#D9820B', ['std-data', 'std-json'])}
    ${sep}
    ${stdCategory('std-time-random', '时间与随机', '#5563EB', ['std-time', 'std-random'])}
    ${sep}
    ${stdCategory('std-net-os', '网络与系统', '#64748B', ['std-net', 'std-os'])}
    ${sep}
    ${stdCategory('std-ui', '界面输出', '#D9820B', ['std-ui'])}
    ${sep}
    ${stdCategory('cogame', 'COGame 综合', '#0E9E6E', ['cogame'])}
    ${sep}
    ${stdCategory('cogame2', 'COGame 2D', '#17A356', ['cogame2'])}
    ${sep}
    ${stdCategory('cogame3', 'COGame 3D', '#8E5CF0', ['cogame3'])}
    ${sep}
    ${stdCategory('cogl', 'COGL 图形底座', '#0891B2', ['cogl'])}
    ${sep}
    ${stdCategory('cmo', 'CMO 影音', '#E0455F', ['cmo'])}
    ${sep}
    ${typeCategory()}
    ${sep}
    ${dictCategory()}
    ${sep}
    ${sequenceCategory()}
    ${sep}
    ${higherOrderCategory()}
    ${sep}
    ${pointerCategory()}
    ${sep}
    ${classCategory()}
    ${sep}
    <category name="变量" id="variables" colour="#D9820B" secondaryColour="#B96A06" custom="VARIABLE"></category>
    ${sep}
    <category name="列表" id="lists" colour="#E2622A" secondaryColour="#C24E1D" custom="LIST"></category>
    ${sep}
    <category name="函数" id="myBlocks" colour="#4A6CF7" secondaryColour="#3557D6" custom="PROCEDURE"></category>
    </xml>`;
}
