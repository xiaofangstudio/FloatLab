/**
 * FloatLab block -> Copper compiler.
 *
 * The block editor is only the visual layer. Every stack in the workspace is
 * lowered to Copper source and executed by the persistent Rust/wasm VM. No
 * scratch-vm opcode is interpreted here.
 */
import {COPPER_BLOCKS} from './catalog.js';

const SPEC_BY_TYPE = {};
COPPER_BLOCKS.forEach(spec => {
    if (!SPEC_BY_TYPE[spec.type]) SPEC_BY_TYPE[spec.type] = spec;
});

const IDENT = /^[\p{L}_][\p{L}\p{N}_]*$/u;
const safeName = value => {
    let name = String(value == null ? '' : value).trim().replace(/\s+/gu, '_');
    name = name.replace(/[^\p{L}\p{N}_]/gu, '_');
    if (!name) name = 'v';
    if (!IDENT.test(name)) name = `v_${name}`;
    return name;
};

const field = (block, name, fallback = '') => {
    if (!block) return fallback;
    const value = block.getFieldValue ? block.getFieldValue(name) :
        (block.getField && block.getField(name) ? block.getField(name).getText() : '');
    return value === null || value === undefined || value === '' ? fallback : value;
};

const inputBlock = (block, name) => (block && block.getInputTargetBlock ? block.getInputTargetBlock(name) : null);

// FloatLab blocks use their own `fl_` vocabulary. The compiler keeps the
// lowering names internal and never exposes a Scratch opcode namespace.
const typeOf = block => {
    if (!block || !block.type) return '';
    return block.type.startsWith('fl_') ? block.type.slice(3) : block.type;
};

// Blockly can keep a dropdown either on the statement block itself or on a
// small shadow menu block. Resolve both without assuming one particular shape.
const menuValue = (block, inputName, fieldName, fallback = '') => {
    const child = inputBlock(block, inputName);
    const source = child || block;
    return field(source, fieldName, fallback);
};

const variableId = block => {
    if (!block) return '';
    const variableField = block.getField && (block.getField('VARIABLE') || block.getField('VAR'));
    return variableField && variableField.getValue ? variableField.getValue() : '';
};

const variableName = block => {
    const id = variableId(block);
    const workspace = block && block.workspace;
    const variable = workspace && workspace.getVariableById ? workspace.getVariableById(id) : null;
    if (variable && variable.name) return safeName(variable.name);
    const variableField = block && block.getField && (block.getField('VARIABLE') || block.getField('VAR'));
    if (variableField) {
        const text = variableField.getText ? variableField.getText() : '';
        if (text) return safeName(text);
    }
    return '变量';
};

const literal = value => JSON.stringify(String(value == null ? '' : value));

const argumentList = value => {
    const text = String(value == null ? '' : value).trim();
    if (!text) return '';
    return text.split(',').map(part => {
        const item = part.trim();
        if (!item) return '""';
        if (/^-?(?:\d+\.?\d*|\.\d+)$/u.test(item)) return item;
        if ((item.startsWith('"') && item.endsWith('"')) ||
            (item.startsWith("'") && item.endsWith("'"))) return item;
        return literal(item);
    }).join(', ');
};

const number = value => {
    const text = String(value == null ? '' : value).trim();
    const n = Number(text);
    return Number.isFinite(n) ? String(n) : '0';
};

const KEY_NAMES = {
    space: 'space',
    'up arrow': 'up',
    'down arrow': 'down',
    'left arrow': 'left',
    'right arrow': 'right',
    any: 'any'
};

const keyGlobal = value => {
    const raw = String(value || '').trim();
    if (KEY_NAMES[raw]) return `key_${KEY_NAMES[raw]}`;
    if (/^[a-zA-Z]$/u.test(raw)) return `key_${raw.toLowerCase()}`;
    return 'key_any';
};

const effectGlobal = value => {
    const raw = String(value || '').trim().toLowerCase();
    if (raw === 'color') return 'effect_color';
    if (raw === 'fisheye') return 'effect_fisheye';
    if (raw === 'whirl') return 'effect_whirl';
    if (raw === 'pixelate') return 'effect_pixelate';
    if (raw === 'mosaic') return 'effect_mosaic';
    if (raw === 'brightness') return 'effect_brightness';
    if (raw === 'ghost') return 'effect_ghost';
    return `effect_${safeName(raw || 'other')}`;
};

const opName = block => String(field(block, 'OPERATOR', 'abs')).toLowerCase();

const mutationAttributes = block => {
    if (!block || !block.mutationToDom) return {};
    try {
        const dom = block.mutationToDom();
        if (!dom || !dom.getAttribute) return {};
        return {
            proccode: dom.getAttribute('proccode') || '',
            argumentids: dom.getAttribute('argumentids') || '[]',
            argumentnames: dom.getAttribute('argumentnames') || '[]'
        };
    } catch (error) {
        return {};
    }
};

const parseArgumentList = value => {
    try {
        const parsed = JSON.parse(value || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        return [];
    }
};

const procedureInfo = block => {
    const attributes = mutationAttributes(block);
    const proccode = attributes.proccode || (block && block.getProcCode ? block.getProcCode() : '');
    const base = String(proccode).split('%')[0].trim() || '函数';
    const names = parseArgumentList(attributes.argumentnames);
    const ids = parseArgumentList(attributes.argumentids);
    const placeholderCount = (String(proccode).match(/%[snb]/gu) || []).length;
    const argCount = Math.max(names.length, ids.length, placeholderCount);
    return {
        name: `fn_${safeName(base)}`,
        proccode,
        names,
        ids,
        argCount,
        params: Array.from({length: argCount}, (_, index) =>
            `arg_${safeName(names[index] || `参数${index + 1}`)}`)
    };
};

const procedureCall = block => {
    const info = procedureInfo(block);
    const args = Array.from({length: info.argCount}, (_, index) => {
        const id = info.ids[index] || `ARG${index}`;
        return expr(inputBlock(block, id), '0');
    });
    return `${info.name}(${args.join(', ')})`;
};

const expr = (block, fallback = '0') => {
    if (!block) return fallback;
    const type = typeOf(block);

    if (type === 'math_number' || type === 'math_whole_number' ||
        type === 'math_positive_number' || type === 'math_integer' ||
        type === 'math_positive_integer' || type === 'math_angle') {
        return number(field(block, 'NUM', '0'));
    }
    if (type === 'text') return literal(field(block, 'TEXT', ''));
    if (type === 'logic_boolean') return String(field(block, 'BOOL', 'TRUE')) === 'TRUE' ? 'true' : 'false';
    if (type === 'variables_get' || type === 'data_variable') {
        return variableName(block);
    }
    if (type === 'motion_xposition') return 'x';
    if (type === 'motion_yposition') return 'y';
    if (type === 'motion_direction') return 'direction';
    if (type === 'looks_size') return 'size';
    if (type === 'looks_costumenumbername') {
        return String(field(block, 'NUMBER_NAME', 'number')) === 'number' ? 'costume_index' : 'costume_name';
    }
    if (type === 'looks_backdropnumbername') {
        return String(field(block, 'NUMBER_NAME', 'number')) === 'number' ? 'backdrop_index' : 'backdrop_name';
    }
    if (type === 'sensing_mousex') return 'mouse_x';
    if (type === 'sensing_mousey') return 'mouse_y';
    if (type === 'sensing_mousedown') return 'mouse_down';
    if (type === 'sensing_keypressed') {
        return keyGlobal(menuValue(block, 'KEY_OPTION', 'KEY_OPTION', 'space'));
    }
    if (type === 'sensing_timer') return '(engine_time - timer_base)';
    if (type === 'sensing_dayssince2000') return 'engine_time';
    if (type === 'sensing_username') return literal('小方');
    if (type === 'sensing_answer') return 'answer';
    if (type === 'sensing_touchingobject') return 'mouse_touching';
    if (type === 'sensing_distanceto') return 'mouse_distance';
    if (type === 'sensing_current') {
        const part = String(field(block, 'CURRENTMENU', 'YEAR')).toUpperCase();
        if (part === 'MONTH') return '11';
        if (part === 'DATE') return '22';
        if (part === 'DAYOFWEEK') return '6';
        if (part === 'HOUR') return '12';
        if (part === 'MINUTE') return '0';
        if (part === 'SECOND') return '0';
        return '2026';
    }

    if (type === 'operator_add') return `(${expr(inputBlock(block, 'NUM1'), '0')} + ${expr(inputBlock(block, 'NUM2'), '0')})`;
    if (type === 'operator_subtract') return `(${expr(inputBlock(block, 'NUM1'), '0')} - ${expr(inputBlock(block, 'NUM2'), '0')})`;
    if (type === 'operator_multiply') return `(${expr(inputBlock(block, 'NUM1'), '0')} * ${expr(inputBlock(block, 'NUM2'), '0')})`;
    if (type === 'operator_divide') return `(${expr(inputBlock(block, 'NUM1'), '0')} / ${expr(inputBlock(block, 'NUM2'), '1')})`;
    if (type === 'operator_mod') return `(${expr(inputBlock(block, 'NUM1'), '0')} % ${expr(inputBlock(block, 'NUM2'), '1')})`;
    if (type === 'operator_random') return `random(${expr(inputBlock(block, 'FROM'), '1')}, ${expr(inputBlock(block, 'TO'), '10')})`;
    if (type === 'operator_round') return `round(${expr(inputBlock(block, 'NUM'), '0')})`;
    if (type === 'operator_mathop') {
        const op = opName(block);
        const map = {
            abs: 'abs', floor: 'floor', ceiling: 'ceil', sqrt: 'sqrt',
            sin: 'sin', cos: 'cos', tan: 'tan', asin: 'asin', acos: 'acos',
            atan: 'atan', ln: 'log', log: 'log', exp: 'exp'
        };
        return `${map[op] || 'abs'}(${expr(inputBlock(block, 'NUM'), '0')})`;
    }
    if (type === 'operator_gt') return `(${expr(inputBlock(block, 'OPERAND1'), '0')} > ${expr(inputBlock(block, 'OPERAND2'), '0')})`;
    if (type === 'operator_lt') return `(${expr(inputBlock(block, 'OPERAND1'), '0')} < ${expr(inputBlock(block, 'OPERAND2'), '0')})`;
    if (type === 'operator_equals') return `(${expr(inputBlock(block, 'OPERAND1'), '0')} == ${expr(inputBlock(block, 'OPERAND2'), '0')})`;
    if (type === 'operator_and') return `(${expr(inputBlock(block, 'OPERAND1'), 'true')} && ${expr(inputBlock(block, 'OPERAND2'), 'true')})`;
    if (type === 'operator_or') return `(${expr(inputBlock(block, 'OPERAND1'), 'true')} || ${expr(inputBlock(block, 'OPERAND2'), 'true')})`;
    if (type === 'operator_not') return `(!${expr(inputBlock(block, 'OPERAND'), 'true')})`;
    if (type === 'operator_join') return `join(${expr(inputBlock(block, 'STRING1'), '""')}, ${expr(inputBlock(block, 'STRING2'), '""')})`;
    if (type === 'operator_letter_of') return `char(${expr(inputBlock(block, 'STRING'), '""')}, ${expr(inputBlock(block, 'LETTER'), '1')})`;
    if (type === 'operator_length') return `len(${expr(inputBlock(block, 'STRING'), '""')})`;
    if (type === 'operator_contains') return `contain(${expr(inputBlock(block, 'STRING1'), '""')}, ${expr(inputBlock(block, 'STRING2'), '""')})`;

    if (type === 'data_listcontents') return literal('');
    if (type === 'argument_reporter_string_number') return `arg_${safeName(field(block, 'VALUE', 'value'))}`;
    if (type === 'argument_reporter_boolean') return `arg_${safeName(field(block, 'VALUE', 'value'))}`;
    if (type === 'func_value') {
        return `fn_${safeName(field(block, 'NAME', '函数'))}(${argumentList(field(block, 'ARGS', ''))})`;
    }
    if (type === 'procedures_call') return procedureCall(block);

    if (type.indexOf('copper_') === 0) {
        const spec = SPEC_BY_TYPE[type];
        if (spec && spec.reporter) return copperExpr(block, spec);
    }
    return fallback;
};

const inputNameFor = (spec, index) => {
    if (spec.params && spec.params.length) return `ARG${index}`;
    if (spec.inputs && spec.inputs.length) return spec.inputs[index];
    return null;
};

const copperExpr = (block, spec) => {
    const ast = spec.ast || '';
    if (spec.call || spec.method) {
        const defaults = {
            number: '0',
            text: '""',
            boolean: 'false',
            list: '[]',
            dict: '{}',
            function: 'null',
            any: '0'
        };
        const args = (spec.params || []).map((_, index) => {
            const name = inputNameFor(spec, index);
            const fallback = defaults[spec.paramTypes && spec.paramTypes[index]] || '0';
            return name ? expr(inputBlock(block, name), fallback) : fallback;
        });
        if (spec.method) {
            return `${args[0]}.${spec.method}(${args.slice(1).join(', ')})`;
        }
        return `${spec.call}(${args.join(', ')})`;
    }
    if (ast === 'ans') return 'answer';
    if (ast === 'time_read') return '(engine_time - timer_base)';
    if (ast === 'mouse_down_on' || ast === 'mouse_down_sprite' || ast === 'mouse_down') return 'mouse_down';
    if (ast === 'mouse_hit') return 'mouse_touching';
    if (ast === 'mouse_dist') return 'mouse_distance';
    if (ast === 'edgehit' || ast === 'hit_sprite' || ast === 'hit_color' || ast === 'hit_colors') return 'false';
    if (ast === 'mouse_x') return 'mouse_x';
    if (ast === 'mouse_y') return 'mouse_y';
    if (ast === 'sprite_x') return 'x';
    if (ast === 'sprite_y') return 'y';
    if (ast === 'costnum') return 'costume_index';

    const a = () => expr(inputBlock(block, inputNameFor(spec, 0)), '0');
    const b = () => expr(inputBlock(block, inputNameFor(spec, 1)), '0');
    const c = () => expr(inputBlock(block, inputNameFor(spec, 2)), '0');

    switch (ast) {
    case 'math_add': return `(${a()} + ${b()})`;
    case 'math_sub': return `(${a()} - ${b()})`;
    case 'math_mul': return `(${a()} * ${b()})`;
    case 'math_div': return `(${a()} / ${b()})`;
    case 'math_mod': return `(${a()} % ${b()})`;
    case 'math_pow': return `(${a()} ** ${b()})`;
    case 'math_rand': return `random(${a()}, ${b()})`;
    case 'math_sqrt': return `sqrt(${a()})`;
    case 'math_abs': return `abs(${a()})`;
    case 'math_floor': return `floor(${a()})`;
    case 'math_ceil': return `ceil(${a()})`;
    case 'math_round': return `round(${a()})`;
    case 'cmp_lt': return `(${a()} < ${b()})`;
    case 'cmp_eq': return `(${a()} == ${b()})`;
    case 'cmp_gt': return `(${a()} > ${b()})`;
    case 'logic_and': return `(${a()} && ${b()})`;
    case 'logic_or': return `(${a()} || ${b()})`;
    case 'logic_not': return `(!${a()})`;
    case 'str_join': return `join(${a()}, ${b()})`;
    case 'str_char': return `char(${a()}, ${b()})`;
    case 'str_len': return `len(${a()})`;
    case 'str_contain': return `contain(${a()}, ${b()})`;
    case 'op_address': return `(&(${a()}))`;
    case 'op_deref': return `(*(${a()}))`;
    default: break;
    }

    let text = String(spec.message || '0');
    text = text.replace(/%(\d+)/gu, (match, digit) => {
        const index = Number(digit) - 1;
        const name = inputNameFor(spec, index);
        return name ? expr(inputBlock(block, name), '0') : '0';
    });
    if (/^\s*(if|for|while|try|print|ask|import|return|break|continue|throw)\b/u.test(text)) return '0';
    if (/[{}]/u.test(text)) return '0';
    return `(${text})`;
};

const bodyOf = (block, inputName = 'SUBSTACK') => inputBlock(block, inputName);

const sequence = (firstBlock, indent) => {
    let out = '';
    let current = firstBlock;
    while (current) {
        out += statement(current, indent);
        current = current.getNextBlock();
    }
    return out;
};

const blockSequence = (blocks, indent) => {
    let out = '';
    let current = blocks;
    while (current) {
        out += statement(current, indent);
        current = current.getNextBlock();
    }
    return out;
};

const blockComment = text => `/* ${String(text || '').replace(/[*\/]/gu, '').slice(0, 120)}\n`;

const statement = (block, indent) => {
    if (!block) return '';
    const type = typeOf(block);
    const pad = ' '.repeat(indent);
    const sub = bodyOf(block, 'SUBSTACK');
    const subCode = sub ? sequence(sub, indent + 4) : `${' '.repeat(indent + 4)}/* 空 */\n`;

    if (type === 'motion_movesteps') {
        const steps = expr(inputBlock(block, 'STEPS'), '10');
        return `${pad}x = x + sin(direction * 0.0174533) * (${steps})\n${pad}y = y + cos(direction * 0.0174533) * (${steps})\n`;
    }
    if (type === 'motion_turnright') return `${pad}direction = direction - (${expr(inputBlock(block, 'DEGREES'), '15')})\n`;
    if (type === 'motion_turnleft') return `${pad}direction = direction + (${expr(inputBlock(block, 'DEGREES'), '15')})\n`;
    if (type === 'motion_gotoxy') return `${pad}x = ${expr(inputBlock(block, 'X'), '0')}\n${pad}y = ${expr(inputBlock(block, 'Y'), '0')}\n`;
    if (type === 'motion_glidesecstoxy') return `${pad}x = ${expr(inputBlock(block, 'X'), '0')}\n${pad}y = ${expr(inputBlock(block, 'Y'), '0')}\n`;
    if (type === 'motion_glideto') {
        if (menuValue(block, 'TO', 'TO', '') === '_mouse_') {
            return `${pad}x = mouse_x\n${pad}y = mouse_y\n`;
        }
        return `${pad}x = random(-220, 220)\n${pad}y = random(-160, 160)\n`;
    }
    if (type === 'motion_goto') {
        if (menuValue(block, 'TO', 'TO', '') === '_mouse_') return `${pad}x = mouse_x\n${pad}y = mouse_y\n`;
        return `${pad}x = random(-220, 220)\n${pad}y = random(-160, 160)\n`;
    }
    if (type === 'motion_changexby') return `${pad}x = x + (${expr(inputBlock(block, 'DX'), '10')})\n`;
    if (type === 'motion_setx') return `${pad}x = ${expr(inputBlock(block, 'X'), '0')}\n`;
    if (type === 'motion_changeyby') return `${pad}y = y + (${expr(inputBlock(block, 'DY'), '10')})\n`;
    if (type === 'motion_sety') return `${pad}y = ${expr(inputBlock(block, 'Y'), '0')}\n`;
    if (type === 'motion_pointindirection') return `${pad}direction = ${expr(inputBlock(block, 'DIRECTION'), '90')}\n`;
    if (type === 'motion_pointtowards') return `${pad}direction = atan2(mouse_x - x, mouse_y - y) * 57.29578\n`;
    if (type === 'motion_ifonedgebounce') {
        return `${pad}if (x > 220)\n${pad}    x = 220\n${pad}if (x < -220)\n${pad}    x = -220\n${pad}if (y > 160)\n${pad}    y = 160\n${pad}if (y < -160)\n${pad}    y = -160\n`;
    }
    if (type === 'motion_setrotationstyle') {
        const style = String(field(block, 'STYLE', 'left-right'));
        return `${pad}rotation_style = ${style === 'left-right' ? '1' : (style === 'all around' ? '0' : '2')}\n`;
    }

    if (type === 'looks_say') {
        return `${pad}say_text = ${expr(inputBlock(block, 'MESSAGE'), '""')}\n${pad}say_until = 0\n${pad}say_kind = 0\n`;
    }
    if (type === 'looks_sayforsecs') {
        const secs = expr(inputBlock(block, 'SECS'), '2');
        return `${pad}say_text = ${expr(inputBlock(block, 'MESSAGE'), '""')}\n${pad}say_until = engine_time + (${secs})\n${pad}say_kind = 0\n`;
    }
    if (type === 'looks_think') {
        return `${pad}say_text = ${expr(inputBlock(block, 'MESSAGE'), '""')}\n${pad}say_until = 0\n${pad}say_kind = 1\n`;
    }
    if (type === 'looks_thinkforsecs') {
        const secs = expr(inputBlock(block, 'SECS'), '2');
        return `${pad}say_text = ${expr(inputBlock(block, 'MESSAGE'), '""')}\n${pad}say_until = engine_time + (${secs})\n${pad}say_kind = 1\n`;
    }
    if (type === 'looks_switchcostumeto') {
        return `${pad}costume_name = ${literal(menuValue(block, 'COSTUME', 'COSTUME', '小方'))}\n${pad}costume_index = 0\n`;
    }
    if (type === 'looks_nextcostume') return `${pad}costume_name = ""\n${pad}costume_index = costume_index + 1\n`;
    if (type === 'looks_switchbackdropto') {
        return `${pad}backdrop_name = ${literal(menuValue(block, 'BACKDROP', 'BACKDROP', '玻璃晨雾'))}\n${pad}backdrop_index = 0\n`;
    }
    if (type === 'looks_nextbackdrop') return `${pad}backdrop_name = ""\n${pad}backdrop_index = backdrop_index + 1\n`;
    if (type === 'looks_setsizeto') return `${pad}size = ${expr(inputBlock(block, 'SIZE'), '100')}\n`;
    if (type === 'looks_changesizeby') return `${pad}size = size + (${expr(inputBlock(block, 'CHANGE'), '10')})\n`;
    if (type === 'looks_show') return `${pad}visible = 1\n`;
    if (type === 'looks_hide') return `${pad}visible = 0\n`;
    if (type === 'looks_seteffectto') {
        return `${pad}${effectGlobal(field(block, 'EFFECT', 'color'))} = ${expr(inputBlock(block, 'VALUE'), '0')}\n`;
    }
    if (type === 'looks_changeeffectby') {
        const effect = effectGlobal(field(block, 'EFFECT', 'color'));
        return `${pad}${effect} = ${effect} + (${expr(inputBlock(block, 'CHANGE'), '0')})\n`;
    }
    if (type === 'looks_cleargraphiceffects') {
        return `${pad}effect_color = 0\n${pad}effect_brightness = 0\n${pad}effect_ghost = 0\n${pad}effect_fisheye = 0\n${pad}effect_whirl = 0\n${pad}effect_pixelate = 0\n${pad}effect_mosaic = 0\n`;
    }
    if (type === 'looks_gotofrontback') return `${pad}layer = ${String(field(block, 'FRONT_BACK', 'front')) === 'front' ? '999' : '-999'}\n`;
    if (type === 'looks_goforwardbackwardlayers') {
        const dir = String(field(block, 'FORWARD_BACKWARD', 'forward')) === 'forward' ? '1' : '-1';
        return `${pad}layer = layer + ${dir} * (${expr(inputBlock(block, 'NUM'), '1')})\n`;
    }

    if (type === 'sound_play' || type === 'sound_playuntildone') {
        return `${pad}sound_name = ${literal(menuValue(block, 'SOUND_MENU', 'SOUND_MENU', ''))}\n${pad}sound_play = 1\n`;
    }
    if (type === 'sound_stopallsounds') return `${pad}sound_play = 0\n`;
    if (type === 'sound_setvolumeto') return `${pad}volume = ${expr(inputBlock(block, 'VOLUME'), '100')}\n`;
    if (type === 'sound_changevolumeby') return `${pad}volume = volume + (${expr(inputBlock(block, 'VOLUME'), '-10')})\n`;

    if (type === 'control_wait') {
        // The engine is frame based; a hard sleep would freeze the VM. Mark the
        // delay in state so the next frame can pick it up if needed.
        return `${pad}wait_until = engine_time + (${expr(inputBlock(block, 'DURATION'), '1')})\n`;
    }
    if (type === 'control_repeat') {
        return `${pad}repeat (${expr(inputBlock(block, 'TIMES'), '10')})\n${subCode}`;
    }
    if (type === 'control_forever') {
        // A top-level forever is promoted to on_update by compileHat.
        return subCode;
    }
    if (type === 'control_if') {
        return `${pad}if (${expr(inputBlock(block, 'CONDITION'), 'true')})\n${subCode}`;
    }
    if (type === 'control_if_else') {
        const other = bodyOf(block, 'SUBSTACK2');
        const otherCode = other ? sequence(other, indent + 4) : `${' '.repeat(indent + 4)}/* 空 */\n`;
        return `${pad}if (${expr(inputBlock(block, 'CONDITION'), 'true')})\n${subCode}${pad}else\n${otherCode}`;
    }
    if (type === 'control_while') {
        return `${pad}while (${expr(inputBlock(block, 'CONDITION'), 'true')})\n${subCode}`;
    }
    if (type === 'control_repeat_until') {
        return `${pad}while (!(${expr(inputBlock(block, 'CONDITION'), 'false')}))\n${subCode}`;
    }
    if (type === 'control_wait_until') return blockComment('等待条件成立');
    if (type === 'control_stop') return `${pad}stop\n`;
    if (type === 'control_create_clone_of' || type === 'control_delete_this_clone') return blockComment(type);

    if (type === 'event_broadcast' || type === 'event_broadcastandwait') {
        return `${pad}broadcast_msg = ${expr(inputBlock(block, 'BROADCAST_INPUT'), '""')}\n`;
    }

    if (type === 'data_setvariableto') {
        return `${pad}${variableName(block)} = ${expr(inputBlock(block, 'VALUE'), '0')}\n`;
    }
    if (type === 'data_changevariableby') {
        const name = variableName(block);
        return `${pad}${name} = ${name} + (${expr(inputBlock(block, 'VALUE'), '1')})\n`;
    }
    if (type === 'data_showvariable' || type === 'data_hidevariable') return blockComment(type);

    if (type === 'sensing_askandwait') {
        return `${pad}ask_text = ${expr(inputBlock(block, 'QUESTION'), '""')}\n${pad}answer = ""\n`;
    }
    if (type === 'sensing_resettimer') return `${pad}timer_base = engine_time\n`;

    if (type === 'procedures_return') {
        const value = inputBlock(block, 'VALUE');
        return value ? `${pad}return ${expr(value, 'null')}\n` : `${pad}return\n`;
    }
    if (type === 'func_return') {
        const value = inputBlock(block, 'VALUE');
        return value ? `${pad}return ${expr(value, 'null')}\n` : `${pad}return\n`;
    }
    if (type === 'func_call') {
        return `${pad}fn_${safeName(field(block, 'NAME', '函数'))}(${argumentList(field(block, 'ARGS', ''))})\n`;
    }
    if (type === 'procedures_call') {
        return `${pad}${procedureCall(block)}\n`;
    }
    if (type === 'copper_op_ptr_write') {
        return `${pad}*(${expr(inputBlock(block, 'ARG0'), 'null')}) = ${expr(inputBlock(block, 'ARG1'), '0')}\n`;
    }
    if (type === 'copper_core_deref') {
        return `${pad}*(${expr(inputBlock(block, 'ARG0'), 'null')}) = ${expr(inputBlock(block, 'ARG1'), '0')}\n`;
    }

    if (type === 'copper_core_print') {
        return `${pad}print(${expr(inputBlock(block, 'ARG0'), '""')})\n`;
    }
    if (type === 'copper_core_comment') {
        return `${pad}/* ${String(expr(inputBlock(block, 'ARG0'), '""')).replace(/\n/gu, ' ')}\n`;
    }
    if (type === 'copper_core_group_start') {
        return `${pad}/* ─ ${safeName(expr(inputBlock(block, 'ARG0'), '""'))} ─\n`;
    }
    if (type === 'copper_core_time_res') return `${pad}timer_base = engine_time\n`;
    if (type === 'copper_core_import_file' || type === 'copper_core_import_folder') {
        return `${pad}import_path = ${expr(inputBlock(block, 'ARG0'), '""')}\n`;
    }
    if (type === 'copper_core_break') return `${pad}break\n`;
    if (type === 'copper_core_continue') return `${pad}continue\n`;
    if (type === 'copper_core_throw') return `${pad}throw ${expr(inputBlock(block, 'ARG0'), '0')}\n`;
    if (type === 'copper_core_try') return blockComment('try 由 Copper 异常机制处理');

    if (type.indexOf('copper_') === 0) {
        const spec = SPEC_BY_TYPE[type];
        if (spec && !spec.reporter) {
            if (spec.ast === 'comment') return blockComment('注释');
            if (spec.ast === 'group_start') return blockComment('分组');
            let line = String(spec.message || '');
            line = line.replace(/%(\d+)/gu, (match, digit) => {
                const index = Number(digit) - 1;
                const name = inputNameFor(spec, index);
                return name ? expr(inputBlock(block, name), '0') : '0';
            });
            if (!line || /[{}]/u.test(line) || /\/.*\/|balo/u.test(line)) return blockComment(type);
            return `${pad}${line}\n${spec.body ? subCode : ''}`;
        }
    }
    return blockComment(`未支持：${type}`);
};

const collectVariables = workspace => {
    const names = new Set();
    workspace.getAllBlocks(false).forEach(block => {
        const type = typeOf(block);
        if (type === 'data_variable' || type === 'data_setvariableto' ||
            type === 'data_changevariableby' || type === 'data_showvariable' ||
            type === 'data_hidevariable') {
            const name = variableName(block);
            if (name) names.add(name);
        }
    });
    return names;
};

const collectKeys = workspace => {
    const keys = new Set(['space', 'up', 'down', 'left', 'right', 'any']);
    workspace.getAllBlocks(false).forEach(block => {
        if (typeOf(block) === 'sensing_keypressed') {
            const key = menuValue(block, 'KEY_OPTION', 'KEY_OPTION', 'space');
            keys.add(keyGlobal(key).replace('key_', ''));
        }
    });
    return keys;
};

const isHat = type => [
    'event_whenflagclicked', 'event_whenkeypressed', 'event_whenthisspriteclicked',
    'event_whenstageclicked', 'event_whenbroadcastreceived', 'control_start_as_clone'
].includes(type);

const topSequence = hat => {
    const beforeLoop = [];
    let loopBody = null;
    let current = hat.getNextBlock();
    while (current) {
        if (typeOf(current) === 'control_forever') {
            loopBody = current.getInputTargetBlock('SUBSTACK');
            break;
        }
        beforeLoop.push(current);
        current = current.getNextBlock();
    }
    return {beforeLoop, loopBody};
};

const compileWorkspace = workspace => {
    if (!workspace) return {source: '', functions: {}, hasUpdate: false};
    const variables = collectVariables(workspace);
    const keys = collectKeys(workspace);
    const tops = workspace.getTopBlocks(true);

    let startChain = null;
    let updateChain = null;
    let keyChain = null;
    let clickChain = null;
    let broadcastChain = null;
    let cloneChain = null;
    let fallbackChain = null;

    for (const top of tops) {
        const topType = typeOf(top);
        if (topType === 'event_whenflagclicked' && !startChain) {
            const {beforeLoop, loopBody} = topSequence(top);
            startChain = beforeLoop;
            updateChain = loopBody;
        } else if (topType === 'event_whenkeypressed' && !keyChain) {
            keyChain = top.getNextBlock();
        } else if ((topType === 'event_whenthisspriteclicked' || topType === 'event_whenstageclicked') && !clickChain) {
            clickChain = top.getNextBlock();
        } else if (topType === 'event_whenbroadcastreceived' && !broadcastChain) {
            broadcastChain = top.getNextBlock();
        } else if (topType === 'control_start_as_clone' && !cloneChain) {
            cloneChain = top.getNextBlock();
        } else if (topType === 'procedures_definition') {
            // Function definitions are compiled separately, not as a start
            // stack. Their body is reached through getNextBlock().
        } else if (!isHat(topType) && !fallbackChain) {
            fallbackChain = top;
        }
    }

    const declarations = [
        'var x = 0',
        'var y = 0',
        'var direction = 90',
        'var size = 100',
        'var visible = 1',
        'var costume_index = 0',
        'var costume_name = ""',
        'var backdrop_index = 0',
        'var backdrop_name = ""',
        'var say_text = ""',
        'var say_kind = 0',
        'var say_until = 0',
        'var mouse_x = 0',
        'var mouse_y = 0',
        'var mouse_down = 0',
        'var mouse_touching = 0',
        'var mouse_distance = 0',
        'var answer = ""',
        'var engine_time = 0',
        'var dt = 0',
        'var timer_base = 0',
        'var wait_until = 0',
        'var layer = 0',
        'var volume = 100',
        'var sound_name = ""',
        'var sound_play = 0',
        'var broadcast_msg = ""',
        'var ask_text = ""',
        'var import_path = ""',
        'var rotation_style = 0',
        'var effect_color = 0',
        'var effect_brightness = 0',
        'var effect_ghost = 0',
        'var effect_fisheye = 0',
        'var effect_whirl = 0',
        'var effect_pixelate = 0',
        'var effect_mosaic = 0'
    ];
    for (const key of keys) declarations.push(`var key_${key} = 0`);
    const reserved = new Set([
        'x', 'y', 'direction', 'size', 'visible', 'costume_index', 'costume_name',
        'backdrop_index', 'backdrop_name', 'say_text', 'say_kind', 'say_until',
        'mouse_x', 'mouse_y', 'mouse_down', 'mouse_touching', 'mouse_distance',
        'answer', 'engine_time', 'dt', 'timer_base', 'wait_until', 'layer',
        'volume', 'sound_name', 'sound_play', 'broadcast_msg', 'ask_text',
        'import_path', 'rotation_style', 'effect_color', 'effect_brightness',
        'effect_ghost', 'effect_fisheye', 'effect_whirl', 'effect_pixelate',
        'effect_mosaic'
    ]);
    for (const variable of variables) {
        if (!reserved.has(variable)) declarations.push(`var ${variable} = 0`);
    }

    const functions = [];
    const procedureDefinitions = tops.filter(top => top.type === 'procedures_definition');
    for (const definition of procedureDefinitions) {
        const info = procedureInfo(definition.getInputTargetBlock('custom_block') || definition);
        const body = definition.getNextBlock();
        const bodyCode = body ? blockSequence(body, 4) : '    /* 空 */\n';
        functions.push(`function ${info.name}(${info.params.join(', ')})\n${bodyCode}`);
    }
    const studioDefinitions = tops.filter(top => typeOf(top) === 'func_def');
    for (const definition of studioDefinitions) {
        const rawName = String(field(definition, 'NAME', '函数')).trim() || '函数';
        const rawParams = String(field(definition, 'PARAMS', '')).trim();
        const functionName = `fn_${safeName(rawName)}`;
        const params = rawParams
            ? rawParams.split(',').map(item => `arg_${safeName(item.trim())}`).filter(Boolean)
            : [];
        const body = definition.getInputTargetBlock('STACK');
        const bodyCode = body ? sequence(body, 4) : '    /* 空 */\n';
        functions.push(`function ${functionName}(${params.join(', ')})\n${bodyCode}`);
    }
    const startFirst = startChain && startChain.length ? startChain[0] : fallbackChain;
    // `beforeLoop` blocks are held as a list. Do not walk their `next`
    // pointers here: the last one points at the forever block, whose body is
    // compiled into on_update instead.
    let startBody = '    /* 空 */\n';
    if (startChain && startChain.length) {
        startBody = startChain.map(block => statement(block, 4)).join('') || '    /* 空 */\n';
    } else if (fallbackChain) {
        startBody = blockSequence(fallbackChain, 4);
    }
    functions.push(`function on_start()\n${startBody}`);
    if (updateChain) {
        const updateBody = sequence(updateChain, 4);
        functions.push(`function on_update()\n${updateBody || '    /* 空 */\n'}`);
    }
    if (keyChain) functions.push(`function on_key()\n${sequence(keyChain, 4) || '    /* 空 */\n'}`);
    if (clickChain) functions.push(`function on_click()\n${sequence(clickChain, 4) || '    /* 空 */\n'}`);
    if (broadcastChain) functions.push(`function on_broadcast()\n${sequence(broadcastChain, 4) || '    /* 空 */\n'}`);
    if (cloneChain) functions.push(`function on_clone()\n${sequence(cloneChain, 4) || '    /* 空 */\n'}`);

    const source = `${declarations.join('\n')}\n\n${functions.join('\n\n')}\n`;
    return {
        source,
        functions: {
            start: 'on_start',
            update: updateChain ? 'on_update' : null,
            key: keyChain ? 'on_key' : null,
            click: clickChain ? 'on_click' : null,
            broadcast: broadcastChain ? 'on_broadcast' : null,
            clone: cloneChain ? 'on_clone' : null
        },
        hasUpdate: Boolean(updateChain)
    };
};

export {
    compileWorkspace,
    safeName
};
