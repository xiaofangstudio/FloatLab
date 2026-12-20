/**
 * Copper 风格的积木定义与文案（全中文、短句、不溢出）。
 *
 * 在 applyLocale 里调用（排在 ScratchMsgs.setLocale 之后、任何工作区注入之前）：
 *   - 注册新积木 `copper_for`：计数 i 从 a 到 b 步长 s（替代 Scratch 的「重复执行 N 次」）；
 *   - 把控制类文案改成 Copper 语义：「当 … 时循环」「循环直到 …」「跳出循环」「继续下一轮」。
 */

import {t} from '@/i18n';
import {STDLIB_SPECS, stdBlockType, describeStd} from './copperStdlib';
import {registerPaletteProxyBlocks} from './paletteProxy';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let registered = false;

/** 注册 Copper 自己的积木形状（只做一次）。 */
export function registerCopperBlocks(blockly: Any): void {
    if (registered || !blockly?.Blocks) {
        return;
    }
    registered = true;
    registerPaletteProxyBlocks(blockly);
    // ---- Copper 原生：类型 ----
    const reporter = (name: string, msg: string, args: Any[], tip: string, colour = '#0891B2') => {
        blockly.Blocks[name] = {
            init(this: Any): void {
                this.jsonInit({message0: msg, args0: args, output: null, inputsInline: true, outputShape: 2});
                if (typeof this.setColour === 'function') {
                    this.setColour(colour);
                }
                this.setTooltip(tip);
            }
        };
    };
    const valIn = (name: string, _label = '值'): Any => ({type: 'input_value', name});
    reporter('copper_type_of', '类型 %1', [valIn('VALUE')], '返回值的类型名：int / float / str / bool / list / dict');
    reporter('copper_to_int', '转整数 %1', [valIn('VALUE')], '把值转成整数（向下取整，不是数字就是 0）');
    reporter('copper_to_float', '转小数 %1', [valIn('VALUE')], '把值转成小数');
    reporter('copper_to_str', '转文本 %1', [valIn('VALUE')], '把值转成文本');
    reporter('copper_to_bool', '转布尔 %1', [valIn('VALUE')], '把值转成布尔');

    // ---- 数学增强（Copper 内建 pow/sqrt/abs/floor/ceil/atan2/log）----
    reporter('copper_pow', '幂 %1 的 %2 次方', [valIn('A'), valIn('B')], '幂运算');
    reporter('copper_sqrt', '平方根 %1', [valIn('VALUE')], '平方根');
    reporter('copper_abs', '绝对值 %1', [valIn('VALUE')], '绝对值');
    reporter('copper_floor', '向下取整 %1', [valIn('VALUE')], '向下取整');
    reporter('copper_ceil', '向上取整 %1', [valIn('VALUE')], '向上取整');
    reporter('copper_atan2', 'atan2 %1 %2', [valIn('Y'), valIn('X')], 'atan2(y, x)，返回角度（弧度）');
    reporter('copper_log', '自然对数 %1', [valIn('VALUE')], '自然对数');
    reporter('copper_pi', '圆周率 π', [], '圆周率');

    // ---- 字符串增强（Copper 内建 upper/lower/trim/split/indexof/substr）----
    reporter('copper_str_upper', '转大写 %1', [valIn('VALUE')], '转成大写');
    reporter('copper_str_lower', '转小写 %1', [valIn('VALUE')], '转成小写');
    reporter('copper_str_trim', '去首尾空格 %1', [valIn('VALUE')], '去掉首尾空格');
    reporter('copper_str_split', '按 %2 分割 %1', [valIn('VALUE'), valIn('SEP')], '按分隔符切成列表');
    reporter('copper_str_indexof', '在 %1 里找 %2', [valIn('VALUE'), valIn('NEEDLE')], '找不到返回 -1');
    reporter('copper_str_substr', '取 %1 从 %2 起长 %3', [valIn('VALUE'), valIn('START'), valIn('LEN')], '按位置截取一段文本');

    // ---- Copper 原生：指针与手动内存 ----
    reporter('copper_ptr_alloc', '分配内存 值 %1', [valIn('VALUE')], '在手动内存里分配一格并放入值，返回指针');
    reporter('copper_ptr_get', '指针 %1 的值', [valIn('PTR')], '解引用：读指针指向的值');
    reporter('copper_ptr_offset', '指针 %1 偏移 %2', [valIn('PTR'), valIn('OFFSET')], '指针偏移若干格');
    blockly.Blocks['copper_ptr_set'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '把指针 %1 的值设为 %2',
                args0: [valIn('PTR'), valIn('VALUE')],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') {
                this.setColour('#9457E8');
            }
            this.setTooltip('解引用写：把值写进指针指向的那格内存');
        }
    };
    blockly.Blocks['copper_ptr_free'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '释放指针 %1',
                args0: [valIn('PTR')],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') {
                this.setColour('#9457E8');
            }
            this.setTooltip('释放指针占用的手动内存');
        }
    };

    // ---- Copper 原生：类与对象 ----
    reporter('copper_obj_new', '新建 %1 对象', [{type: 'input_value', name: 'CLASS'}], '按类名创建一个新对象');
    reporter('copper_obj_get', '对象 %1 的 %2', [valIn('OBJECT'), valIn('FIELD')], '读对象的字段');
    reporter('copper_obj_class', '对象 %1 的类名', [valIn('OBJECT')], '返回对象属于哪个类');
    reporter('copper_obj_fields', '对象 %1 的所有字段', [valIn('OBJECT')], '返回对象除类名外的所有字段名列表');
    reporter('copper_obj_has', '对象 %1 有字段 %2', [valIn('OBJECT'), valIn('FIELD')], '判断对象有没有这个字段');
    blockly.Blocks['copper_obj_delete'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '删除对象 %1 的字段 %2',
                args0: [valIn('OBJECT'), valIn('FIELD')],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') {
                this.setColour('#9457E8');
            }
            this.setTooltip('删掉对象的一个字段');
        }
    };
    blockly.Blocks['copper_obj_set'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '对象 %1 的 %2 设为 %3',
                args0: [valIn('OBJECT'), valIn('FIELD'), valIn('VALUE')],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') {
                this.setColour('#9457E8');
            }
            this.setTooltip('给对象的字段写入值（没有就新建）');
        }
    };

    // ---- Copper 原生：字典 ----
    reporter('copper_dict_new', '新字典', [], '新建一个空字典');
    reporter('copper_dict_get', '字典 %1 的 %2', [valIn('DICT'), valIn('KEY')],
        '读字典里键对应的值，没有这个键返回空');
    reporter('copper_dict_has', '字典 %1 有键 %2', [valIn('DICT'), valIn('KEY')], '判断字典里有没有这个键');
    reporter('copper_dict_keys', '字典 %1 的所有键', [valIn('DICT')], '返回字典所有键组成的列表');
    reporter('copper_dict_values', '字典 %1 的所有值', [valIn('DICT')], '返回字典所有值组成的列表');
    reporter('copper_dict_len', '字典 %1 的长度', [valIn('DICT')], '返回字典里键的总数');
    blockly.Blocks['copper_dict_set'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '字典 %1 的 %2 设为 %3',
                args0: [valIn('DICT'), valIn('KEY'), valIn('VALUE')],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') {
                this.setColour('#00A8D8');
            }
            this.setTooltip('给字典的键写入值（没有这个键就新建）');
        }
    };
    blockly.Blocks['copper_dict_delete'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '删除字典 %1 的键 %2',
                args0: [valIn('DICT'), valIn('KEY')],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') {
                this.setColour('#00A8D8');
            }
            this.setTooltip('删除字典里的一个键');
        }
    };
    blockly.Blocks['copper_for'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '计数 %1 从 %2 到 %3 步长 %4',
                args0: [
                    {type: 'field_variable', name: 'VARIABLE', variable: 'i'},
                    {type: 'input_value', name: 'FROM', check: 'Number'},
                    {type: 'input_value', name: 'TO', check: 'Number'},
                    {type: 'input_value', name: 'STEP', check: 'Number'}
                ],
                message1: '%1',
                args1: [{type: 'input_statement', name: 'SUBSTACK'}],
                inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') {
                this.setColour('#4A6CF7');
            }
            this.setTooltip('计数循环：把变量从起始值一步步数到结束值（不含结束值越过的那一步），每步执行里面的积木');
        }
    };

    // ---- Copper 原生：多分支匹配（switch）----
    blockly.Blocks['copper_switch'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '匹配 %1',
                args0: [valIn('MATCH')],
                message1: '等于 %1 做 %2',
                args1: [valIn('CASE1'), {type: 'input_statement', name: 'DO1'}],
                message2: '等于 %1 做 %2',
                args2: [valIn('CASE2'), {type: 'input_statement', name: 'DO2'}],
                message3: '等于 %1 做 %2',
                args3: [valIn('CASE3'), {type: 'input_statement', name: 'DO3'}],
                message4: '否则 %1',
                args4: [{type: 'input_statement', name: 'ELSE'}],
                inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') {
                this.setColour('#4A6CF7');
            }
            this.setTooltip('多分支匹配：看值等于哪一个情况就执行对应的一段，都不等就执行否则');
        }
    };

    // ---- Copper 原生：for-in 遍历 ----
    blockly.Blocks['copper_forin'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '遍历列表 %1 每项存入 %2',
                args0: [valIn('LIST'), {type: 'field_variable', name: 'VARIABLE', variable: 'item'}],
                message1: '%1',
                args1: [{type: 'input_statement', name: 'SUBSTACK'}],
                inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') {
                this.setColour('#4A6CF7');
            }
            this.setTooltip('依次取出列表里的每一项，存进变量后执行里面的积木');
        }
    };
    blockly.Blocks['copper_forin_dict'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '遍历字典 %1 键存入 %2',
                args0: [valIn('DICT'), {type: 'field_variable', name: 'VARIABLE', variable: 'key'}],
                message1: '%1',
                args1: [{type: 'input_statement', name: 'SUBSTACK'}],
                inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') {
                this.setColour('#4A6CF7');
            }
            this.setTooltip('依次取出字典里的每一个键，存进变量后执行里面的积木');
        }
    };

    // ---- Copper 原生：列表值运算（配合 split / range / dictallkey 的列表结果）----
    const seqColour = '#E2622A';
    reporter('copper_range', '数列 %1 到 %2', [valIn('FROM'), valIn('TO')], '生成从起始值到结束值的整数列表（含头不含尾）', seqColour);
    reporter('copper_min', '较小值 %1 %2', [valIn('A'), valIn('B')], '返回两个数里较小的一个', seqColour);
    reporter('copper_max', '较大值 %1 %2', [valIn('A'), valIn('B')], '返回两个数里较大的一个', seqColour);
    reporter('copper_list_len', '列表 %1 的长度', [valIn('LIST')], '列表里有多少项', seqColour);
    reporter('copper_list_sum', '列表 %1 的总和', [valIn('LIST')], '把列表里的数字全部加起来', seqColour);
    reporter('copper_list_join', '用 %2 连接列表 %1', [valIn('LIST'), valIn('SEP')], '用分隔符把列表各项连成一段文本', seqColour);
    reporter('copper_list_first', '列表 %1 的第一项', [valIn('LIST')], '取列表第 0 项', seqColour);
    reporter('copper_list_item', '列表 %1 第 %2 项', [valIn('LIST'), valIn('INDEX')], '按从 0 开始的下标取列表项', seqColour);
    reporter('copper_list_slice', '列表 %1 从 %2 到 %3', [valIn('LIST'), valIn('START'), valIn('END')], '切出列表的一段（含头不含尾）', seqColour);
    reporter('copper_list_contains2', '列表 %1 包含 %2', [valIn('LIST'), valIn('ITEM')], '判断列表里有没有这一项', seqColour);
    reporter('copper_list_indexof', '列表 %1 里 %2 的位置', [valIn('LIST'), valIn('ITEM')], '返回这一项的下标（从 0 数），没有返回 -1', seqColour);

    // ---- Copper 原生：闭包 / 内联函数 / 高阶函数 ----
    const fnColour = '#D9488F';
    reporter('copper_fn_lambda', '函数 %1 返回 %2', [
        {type: 'field_variable', name: 'PARAM', variable: 'x'},
        valIn('BODY')
    ], '内联函数 fn(x) return 表达式，可以记住外层环境（闭包）', fnColour);
    reporter('copper_fn_apply', '调用函数 %1 传入 %2', [valIn('FN'), valIn('ARG')], '把函数值拿来调用，传入一个参数', fnColour);
    reporter('copper_list_map', '列表 %1 每项 %2 变成 %3', [
        valIn('LIST'),
        {type: 'field_variable', name: 'VARIABLE', variable: 'item'},
        valIn('BODY')
    ], '对列表每项求值，收集成新列表（高阶函数 map）', fnColour);
    reporter('copper_list_filter', '列表 %1 每项 %2 保留 %3 为真的', [
        valIn('LIST'),
        {type: 'field_variable', name: 'VARIABLE', variable: 'item'},
        valIn('BODY')
    ], '保留条件为真的项组成新列表（高阶函数 filter）', fnColour);
    reporter('copper_list_reduce', '列表 %1 每项 %2 累加进 %3 初始 %4 算 %5', [
        valIn('LIST'),
        {type: 'field_variable', name: 'VARIABLE', variable: 'item'},
        {type: 'field_variable', name: 'ACC', variable: 'acc'},
        valIn('INIT'),
        valIn('BODY')
    ], '把列表折叠成一个值（高阶函数 reduce）', fnColour);

    // ============================================================
    // Copper 原生：流程 / 运算 / 文本 —— 积木栏里不再出现 Scratch 运算符和控制积木
    // ============================================================
    const flowColour = '#4A6CF7';
    const mathColour = '#169C57';
    const textColour = '#0D9488';
    const statement = (name: string, msg: string, args: Any[], colour: string, tip: string, extra?: Any): void => {
        blockly.Blocks[name] = {
            init(this: Any): void {
                this.jsonInit({
                    message0: msg,
                    args0: args,
                    previousStatement: null,
                    nextStatement: null,
                    inputsInline: true,
                    extensions: ['shape_statement'],
                    ...(extra ?? {})
                });
                if (typeof this.setColour === 'function') {
                    this.setColour(colour);
                }
                this.setTooltip(tip);
            }
        };
    };
    const subStack = (name = 'SUBSTACK'): Any => ({type: 'input_statement', name});

    // ============================================================
    // Copper 原生：事件 / 运动 / 外观 / 侦测
    // 彻底替换积木栏里最后一批 Scratch 原积木：形状与字段名沿用成熟实现，
    // 但 type 全部是 copper_*，编译器统一把 copper_* 编成 Copper 宿主调用。
    // ============================================================
    const eventColour = '#2E7CF6';
    const motionColour = '#E5484D';
    const looksColour = '#8E5CF0';
    const sensingColour = '#0891B2';
    const wrapNative = (name: string, baseName: string, colour: string, tip: string): void => {
        const base = blockly.Blocks[baseName];
        if (!base) {
            return;
        }
        blockly.Blocks[name] = {
            ...base,
            init(this: Any): void {
                base.init.call(this);
                if (typeof this.setColour === 'function') this.setColour(colour);
            }
        };
        // 工具提示跟着 Copper 走；保持基类的其它元数据不变。
        const wrapped = blockly.Blocks[name].init;
        blockly.Blocks[name].init = function (this: Any): void {
            wrapped.call(this);
            if (typeof this.setTooltip === 'function') this.setTooltip(tip);
        };
    };
    const nativeMap: Array<[string, string, string, string]> = [
        // 事件
        ['copper_event_when_flag', 'event_whenflagclicked', eventColour, '当绿旗被点击：Copper 脚本入口'],
        ['copper_event_when_key', 'event_whenkeypressed', eventColour, '当按下指定按键'],
        ['copper_event_when_sprite_click', 'event_whenthisspriteclicked', eventColour, '当这个角色被点击'],
        ['copper_event_when_stage_click', 'event_whenstageclicked', eventColour, '当舞台被点击'],
        ['copper_event_when_broadcast', 'event_whenbroadcastreceived', eventColour, '当收到指定广播消息'],
        ['copper_event_broadcast', 'event_broadcast', eventColour, '发送广播消息，不等接收脚本结束'],
        ['copper_event_broadcast_wait', 'event_broadcastandwait', eventColour, '发送广播消息，并等待接收脚本结束'],
        // 运动
        ['copper_motion_move', 'motion_movesteps', motionColour, '沿当前方向移动指定步数'],
        ['copper_motion_turn_right', 'motion_turnright', motionColour, '顺时针旋转指定角度'],
        ['copper_motion_turn_left', 'motion_turnleft', motionColour, '逆时针旋转指定角度'],
        ['copper_motion_point', 'motion_pointindirection', motionColour, '把方向转向指定角度'],
        ['copper_motion_point_towards', 'motion_pointtowards', motionColour, '面向指定目标或鼠标'],
        ['copper_motion_goto_xy', 'motion_gotoxy', motionColour, '瞬间移动到指定坐标'],
        ['copper_motion_goto', 'motion_goto', motionColour, '瞬间移动到指定目标'],
        ['copper_motion_glide_to', 'motion_glideto', motionColour, '在指定秒数内滑行到目标'],
        ['copper_motion_glide_xy', 'motion_glidesecstoxy', motionColour, '在指定秒数内滑行到坐标'],
        ['copper_motion_set_x', 'motion_setx', motionColour, '把 x 坐标设为指定值'],
        ['copper_motion_change_x', 'motion_changexby', motionColour, '把 x 坐标增加指定值'],
        ['copper_motion_set_y', 'motion_sety', motionColour, '把 y 坐标设为指定值'],
        ['copper_motion_change_y', 'motion_changeyby', motionColour, '把 y 坐标增加指定值'],
        ['copper_motion_bounce', 'motion_ifonedgebounce', motionColour, '碰到舞台边缘就反弹'],
        ['copper_motion_rotation_style', 'motion_setrotationstyle', motionColour, '设置旋转方式'],
        ['copper_motion_x', 'motion_xposition', motionColour, '读取当前 x 坐标'],
        ['copper_motion_y', 'motion_yposition', motionColour, '读取当前 y 坐标'],
        ['copper_motion_direction', 'motion_direction', motionColour, '读取当前方向'],
        // 外观
        ['copper_looks_say', 'looks_say', looksColour, '显示对话气泡'],
        ['copper_looks_say_for', 'looks_sayforsecs', looksColour, '显示指定秒数的对话气泡'],
        ['copper_looks_think', 'looks_think', looksColour, '显示思考气泡'],
        ['copper_looks_think_for', 'looks_thinkforsecs', looksColour, '显示指定秒数的思考气泡'],
        ['copper_looks_show', 'looks_show', looksColour, '显示角色'],
        ['copper_looks_hide', 'looks_hide', looksColour, '隐藏角色'],
        ['copper_looks_switch_costume', 'looks_switchcostumeto', looksColour, '切换到指定造型'],
        ['copper_looks_next_costume', 'looks_nextcostume', looksColour, '切换到下一个造型'],
        ['copper_looks_switch_backdrop', 'looks_switchbackdropto', looksColour, '切换舞台背景'],
        ['copper_looks_next_backdrop', 'looks_nextbackdrop', looksColour, '切换到下一个背景'],
        ['copper_looks_set_size', 'looks_setsizeto', looksColour, '把大小设为指定百分比'],
        ['copper_looks_change_size', 'looks_changesizeby', looksColour, '把大小增加指定百分比'],
        ['copper_looks_set_effect', 'looks_seteffectto', looksColour, '设置图形特效强度'],
        ['copper_looks_change_effect', 'looks_changeeffectby', looksColour, '改变图形特效强度'],
        ['copper_looks_clear_effects', 'looks_cleargraphiceffects', looksColour, '清除全部图形特效'],
        ['copper_looks_layer', 'looks_gotofrontback', looksColour, '移到最前面或最后面'],
        ['copper_looks_layer_by', 'looks_goforwardbackwardlayers', looksColour, '向前或向后移动若干层'],
        ['copper_looks_costume_info', 'looks_costumenumbername', looksColour, '读取造型编号或名称'],
        ['copper_looks_size', 'looks_size', looksColour, '读取当前大小'],
        // 侦测
        ['copper_sense_key', 'sensing_keypressed', sensingColour, '指定按键是否正被按下'],
        ['copper_sense_timer', 'sensing_timer', sensingColour, '读取计时器秒数'],
        ['copper_sense_reset_timer', 'sensing_resettimer', sensingColour, '把计时器归零']
    ];
    for (const [name, baseName, colour, tip] of nativeMap) {
        wrapNative(name, baseName, colour, tip);
    }

    // ---- 流程 ----
    // 「如果」直接复用积木库里的可变分支实现：底边有 ➕，可加「否则 / 否则如果」，
    // 旧作品里的 copper_if / copper_if_else 仍然能加载与编译。
    if (blockly.Blocks['control_if']) {
        const base = blockly.Blocks['control_if'];
        blockly.Blocks['copper_if'] = {
            ...base,
            init(this: Any): void {
                base.init.call(this);
                if (typeof this.setColour === 'function') this.setColour(flowColour);
            }
        };
    }
    if (blockly.Blocks['control_if_else']) {
        const base = blockly.Blocks['control_if_else'];
        blockly.Blocks['copper_if_else'] = {
            ...base,
            init(this: Any): void {
                base.init.call(this);
                if (typeof this.setColour === 'function') this.setColour(flowColour);
            }
        };
    }
    blockly.Blocks['copper_while'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '当 %1 成立时循环',
                args0: [valIn('CONDITION')],
                message1: '%1',
                args1: [subStack()],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') this.setColour(flowColour);
            this.setTooltip('条件一直成立就一轮轮重复执行（while）');
        }
    };
    blockly.Blocks['copper_until'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '循环直到 %1 成立',
                args0: [valIn('CONDITION')],
                message1: '%1',
                args1: [subStack()],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') this.setColour(flowColour);
            this.setTooltip('条件不成立就一直循环，成立了才往下走');
        }
    };
    blockly.Blocks['copper_repeat'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '重复 %1 次',
                args0: [valIn('TIMES')],
                message1: '%1',
                args1: [subStack()],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') this.setColour(flowColour);
            this.setTooltip('把里面的积木执行指定次数');
        }
    };
    blockly.Blocks['copper_forever'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '一直循环',
                message1: '%1',
                args1: [subStack()],
                previousStatement: null, nextStatement: null,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') this.setColour(flowColour);
            this.setTooltip('每帧执行一轮，永不停止（可以用「跳出循环」或「停止」结束）');
        }
    };
    statement('copper_wait', '等待 %1 秒', [valIn('DURATION')], flowColour, '暂停这个脚本一段时间（其它脚本照常运行）');
    blockly.Blocks['copper_wait_until'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '等到 %1 成立',
                args0: [valIn('CONDITION')],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') this.setColour(flowColour);
            this.setTooltip('停在这里，直到条件成立才继续往下走');
        }
    };
    statement('copper_break', '跳出循环', [], flowColour, '立刻结束当前这层循环（break）');
    statement('copper_continue', '继续下一轮', [], flowColour, '跳过本轮剩下的积木，直接开始下一轮（continue）');
    // ---- 灰色注释块：纯说明，不参与运行 ----
    blockly.Blocks['copper_comment'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '// %1',
                args0: [{type: 'field_input', name: 'TEXT', text: '在这里写注释'}],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') this.setColour('#64748B');
            this.setTooltip('注释：给自己看的说明，运行时会直接跳过，不产生任何开销');
        }
    };
    blockly.Blocks['copper_stop'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '停止 %1',
                args0: [{
                    type: 'field_dropdown',
                    name: 'STOP_OPTION',
                    options: [
                        ['全部脚本', 'all'],
                        ['这个脚本', 'this script'],
                        ['这个角色的其他脚本', 'other scripts in sprite']
                    ]
                }],
                previousStatement: null, nextStatement: null,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') this.setColour(flowColour);
            this.setTooltip('停止全部脚本、当前脚本，或这个角色的其它脚本');
        }
    };

    // ---- 数学运算 ----
    reporter('copper_add', '相加 %1 %2', [valIn('NUM1'), valIn('NUM2')], '两数相加（+）', mathColour);
    reporter('copper_subtract', '相减 %1 %2', [valIn('NUM1'), valIn('NUM2')], '前数减后数（-）', mathColour);
    reporter('copper_multiply', '相乘 %1 %2', [valIn('NUM1'), valIn('NUM2')], '两数相乘（*）', mathColour);
    reporter('copper_divide', '相除 %1 %2', [valIn('NUM1'), valIn('NUM2')], '前数除后数（/）', mathColour);
    reporter('copper_mod', '取余 %1 %2', [valIn('NUM1'), valIn('NUM2')], '整除后的余数（mod）', mathColour);
    reporter('copper_round', '四舍五入 %1', [valIn('NUM')], '四舍五入到整数（round）', mathColour);
    reporter('copper_random', '随机数 %1 到 %2', [valIn('FROM'), valIn('TO')], '在范围内随机取一个数', mathColour);
    reporter('copper_gt', '大于 %1 %2', [valIn('OPERAND1'), valIn('OPERAND2')], '前数是否大于后数（>）', mathColour);
    reporter('copper_lt', '小于 %1 %2', [valIn('OPERAND1'), valIn('OPERAND2')], '前数是否小于后数（<）', mathColour);
    reporter('copper_equals', '等于 %1 %2', [valIn('OPERAND1'), valIn('OPERAND2')], '两个值是否相等（eq）', mathColour);
    reporter('copper_and', '并且 %1 %2', [valIn('OPERAND1'), valIn('OPERAND2')], '两个条件都成立才成立（&&）', mathColour);
    reporter('copper_or', '或者 %1 %2', [valIn('OPERAND1'), valIn('OPERAND2')], '任意一个条件成立就成立（||）', mathColour);
    reporter('copper_not', '不成立 %1', [valIn('OPERAND')], '把真假反过来（!）', mathColour);
    blockly.Blocks['copper_mathop'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '%1 %2',
                args0: [
                    {
                        type: 'field_dropdown',
                        name: 'OPERATOR',
                        options: [
                            ['绝对值', 'abs'], ['向下取整', 'floor'], ['向上取整', 'ceiling'],
                            ['平方根', 'sqrt'], ['正弦', 'sin'], ['余弦', 'cos'], ['正切', 'tan'],
                            ['反正弦', 'asin'], ['反余弦', 'acos'], ['反正切', 'atan'],
                            ['自然对数', 'ln'], ['以 10 为底的对数', 'log'],
                            ['e 的幂', 'e ^'], ['10 的幂', '10 ^']
                        ]
                    },
                    valIn('NUM')
                ],
                output: null, inputsInline: true, outputShape: 2
            });
            if (typeof this.setColour === 'function') this.setColour(mathColour);
            this.setTooltip('Copper 数学内建函数');
        }
    };

    // ---- 文本运算 ----
    reporter('copper_join', '连接 %1 %2', [valIn('STRING1'), valIn('STRING2')], '把两段文本拼在一起（join）', textColour);
    reporter('copper_letter_of', '文本 %2 的第 %1 个字符', [valIn('LETTER'), valIn('STRING')], '按位置取一个字符（从 1 数起）', textColour);
    reporter('copper_length', '文本 %1 的长度', [valIn('STRING')], '字符个数（strlen）', textColour);
    reporter('copper_contains', '文本 %1 包含 %2', [valIn('STRING1'), valIn('STRING2')], '前一段里有没有后一段（contain）', textColour);
    reporter('copper_starts_with', '文本 %1 开头是 %2', [valIn('STRING1'), valIn('STRING2')], '是否以指定文本开头（starts_with）', textColour);
    reporter('copper_ends_with', '文本 %1 结尾是 %2', [valIn('STRING1'), valIn('STRING2')], '是否以指定文本结尾（ends_with）', textColour);
    reporter('copper_replace', '把文本 %1 里的 %2 换成 %3', [valIn('STRING1'), valIn('STRING2'), valIn('STRING3')], '替换文本里出现的片段（replace）', textColour);
    reporter('copper_str_repeat', '文本 %1 重复 %2 次', [valIn('VALUE'), valIn('TIMES')], '把文本重复若干遍（repeat）', textColour);
    reporter('copper_str_chars', '文本 %1 的字符列表', [valIn('VALUE')], '拆成每个字符组成的列表（chars）', textColour);
    reporter('copper_text_to_int', '文本 %1 转整数', [valIn('VALUE')], '按文本内容转整数（to_int）', textColour);
    reporter('copper_text_to_float', '文本 %1 转小数', [valIn('VALUE')], '按文本内容转小数（to_float）', textColour);

    // ---- Copper 原生：变量（积木栏里的变量分类也换成这套原生积木）----
    const varColour = '#D9820B';
    const listColour = '#E2622A';
    const varField = (): Any => ({type: 'field_variable', name: 'VARIABLE', variable: '变量'});
    const listField = (): Any => ({type: 'field_variable', name: 'LIST', variable: '列表', variableTypes: ['list']});
    reporter('copper_var', '变量 %1', [varField()], '读取变量当前的值', varColour);
    statement('copper_var_set', '把变量 %1 设为 %2', [varField(), valIn('VALUE')], varColour, '给变量赋一个新值');
    statement('copper_var_change', '把变量 %1 增加 %2', [varField(), valIn('VALUE')], varColour, '把变量加上一个数');
    statement('copper_var_show', '显示变量 %1', [varField()], varColour, '在舞台上显示这个变量的监视器');
    statement('copper_var_hide', '隐藏变量 %1', [varField()], varColour, '在舞台上隐藏这个变量');

    // ---- Copper 原生：列表（列表分类里的操作积木全部换成原生 Copper 列表）----
    reporter('copper_list', '列表 %1', [listField()], '读取整个列表的值', listColour);
    statement('copper_list_add', '把 %2 加入列表 %1', [listField(), valIn('ITEM')], listColour, '在列表末尾追加一项');
    statement('copper_list_delete', '删除列表 %1 的第 %2 项', [listField(), valIn('INDEX')], listColour, '删掉指定位置的一项（也接受 all / last）');
    statement('copper_list_clear', '清空列表 %1', [listField()], listColour, '删除列表里的全部项');
    statement('copper_list_insert', '在列表 %1 第 %2 项前插入 %3', [listField(), valIn('INDEX'), valIn('ITEM')], listColour, '在指定位置插入一项');
    statement('copper_list_replace', '把列表 %1 第 %2 项换成 %3', [listField(), valIn('INDEX'), valIn('ITEM')], listColour, '替换指定位置的一项');
    reporter('copper_list_get', '列表 %1 的第 %2 项', [listField(), valIn('INDEX')], '按位置读列表里的一项（从 1 数起）', listColour);
    reporter('copper_list_index', '列表 %1 里 %2 的位置', [listField(), valIn('ITEM')], '返回这一项的位置（从 1 数起），没有返回 0', listColour);
    reporter('copper_list_length', '列表 %1 的长度', [listField()], '列表里有多少项（len）', listColour);
    reporter('copper_list_has', '列表 %1 包含 %2', [listField(), valIn('ITEM')], '判断列表里有没有这一项（listin）', listColour);
    reporter('copper_list_count', '列表 %1 里 %2 的数量', [listField(), valIn('ITEM')], '数一数列表里有多少个这样的项', listColour);
    statement('copper_list_show', '显示列表 %1', [listField()], listColour, '在舞台上显示这个列表的监视器');
    statement('copper_list_hide', '隐藏列表 %1', [listField()], listColour, '在舞台上隐藏这个列表');

    // ============================================================
    // Copper 原生：真正的 class / 字段 / 方法 / self（不是 Scratch 那种伪对象）
    // ============================================================
    const classColour = '#9457E8';
    const classFieldIn = (name: string, value: string): Any => ({
        type: 'field_input', name, text: value
    });
    blockly.Blocks['copper_class_def'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '定义类 %1 继承 %2',
                args0: [classFieldIn('CLASS_NAME', '角色'), classFieldIn('PARENT', '')],
                message1: '%1',
                args1: [{type: 'input_statement', name: 'SUBSTACK'}],
                extensions: ['shape_hat']
            });
            if (typeof this.setColour === 'function') this.setColour(classColour);
            this.setTooltip('Copper class 定义：里面放字段和方法；继承一栏留空就是不继承');
        }
    };
    blockly.Blocks['copper_class_field'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '字段 %1 默认 %2',
                args0: [classFieldIn('FIELD', 'hp'), valIn('VALUE')],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') this.setColour(classColour);
            this.setTooltip('类里的字段和默认值（Copper class 体里的成员变量）');
        }
    };
    blockly.Blocks['copper_method_def'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '方法 %1 参数 %2',
                args0: [classFieldIn('METHOD', 'jump'), classFieldIn('PARAMS', '')],
                message1: '%1',
                args1: [{type: 'input_statement', name: 'SUBSTACK'}],
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') this.setColour(classColour);
            this.setTooltip('类里的方法定义；参数用英文逗号分隔，留空就是无参数');
        }
    };
    reporter('copper_param', '参数 %1', [classFieldIn('NAME', 'x')], '读取当前方法/函数的参数', classColour);
    reporter('copper_self', '自己 self', [], '当前对象自己（self / this）', classColour);
    reporter('copper_self_get', '自己的字段 %1', [classFieldIn('FIELD', 'hp')], '读取 self.字段', classColour);
    statement('copper_self_set', '把自己的字段 %1 设为 %2', [classFieldIn('FIELD', 'hp'), valIn('VALUE')], classColour, '写入 self.字段 = 值');
    reporter('copper_field_get', '对象 %1 的字段 %2', [valIn('OBJECT'), classFieldIn('FIELD', 'hp')], '读取对象的字段（obj.字段）', classColour);
    statement('copper_field_set', '把对象 %1 的字段 %2 设为 %3', [valIn('OBJECT'), classFieldIn('FIELD', 'hp'), valIn('VALUE')], classColour, '写入 对象.字段 = 值');
    reporter('copper_class_new', '新建 %1 参数 %2 %3 %4', [
        classFieldIn('CLASS', '角色'), valIn('ARG1'), valIn('ARG2'), valIn('ARG3')
    ], 'new 类名(参数…)，自动调用 init 构造方法', classColour);
    reporter('copper_method_call', '对象 %1 的方法 %2 参数 %3 %4 %5', [
        valIn('OBJECT'), classFieldIn('METHOD', 'jump'), valIn('ARG1'), valIn('ARG2'), valIn('ARG3')
    ], '调用对象的方法并拿到返回值（obj.方法(参数…)）', classColour);
    statement('copper_method_do', '对象 %1 调方法 %2 参数 %3 %4 %5', [
        valIn('OBJECT'), classFieldIn('METHOD', 'jump'), valIn('ARG1'), valIn('ARG2'), valIn('ARG3')
    ], classColour, '调用对象的方法（不要返回值时用）');
    reporter('copper_self_call', '自己的方法 %1 参数 %2 %3 %4', [
        classFieldIn('METHOD', 'jump'), valIn('ARG1'), valIn('ARG2'), valIn('ARG3')
    ], '在方法内部调用自己的另一个方法', classColour);
    blockly.Blocks['copper_return'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '返回 %1',
                args0: [valIn('VALUE')],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') this.setColour(classColour);
            this.setTooltip('从方法/函数里返回一个值');
        }
    };
    blockly.Blocks['copper_super'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '父类构造 参数 %1 %2 %3',
                args0: [valIn('ARG1'), valIn('ARG2'), valIn('ARG3')],
                previousStatement: null, nextStatement: null, inputsInline: true,
                extensions: ['shape_statement']
            });
            if (typeof this.setColour === 'function') this.setColour(classColour);
            this.setTooltip('在子类的 init 里调用父类构造方法（super(参数…)）');
        }
    };

    // ---- Copper 标准库 / COGame / COGL / CMO 积木 ----
    // 统一用一份目录注册，type 固定为 copper_std_<库>_<函数>，编译时直接去掉前缀变成库调用。
    for (const spec of STDLIB_SPECS) {
        const args = spec.args ?? [];
        // 所有参数排成单行：积木高度恒定，只跟着内容变宽。积木栏里过长的自动用
        // 紧凑摘要替身（见 copperToolbox.ts / paletteProxy.ts），拖出来才是完整长积木。
        const def: Any = {inputsInline: true};
        if (!args.length) {
            def.message0 = spec.zh;
            def.args0 = [];
        } else {
            const parts: string[] = [spec.zh];
            const argsList: Any[] = [];
            args.forEach(([label], gi) => {
                parts.push(`[${label}] %${argsList.length + 1}`);
                argsList.push(valIn(`ARG${gi + 1}`));
            });
            def.message0 = parts.join(' ');
            def.args0 = argsList;
        }
        const type = stdBlockType(spec);
        blockly.Blocks[type] = {
            init(this: Any): void {
                if (spec.stmt) {
                    def.previousStatement = null;
                    def.nextStatement = null;
                    def.extensions = ['shape_statement'];
                } else {
                    def.output = null;
                    def.outputShape = 2;
                }
                this.jsonInit(def);
                if (typeof this.setColour === 'function') this.setColour(spec.color);
                this.setTooltip(describeStd(spec));
            }
        };
    }

    // ---- 屏幕（编程猫式第几屏）----
    // 编译时映射到已有的 gandiScene 扩展原语，「屏幕编号」就是场景在列表里的第几项。
    blockly.Blocks['copper_screen_when_switch'] = {
        init(this: Any): void {
            this.jsonInit({message0: '当切换到本屏幕', extensions: ['shape_hat']});
            if (typeof this.setColour === 'function') this.setColour(eventColour);
            this.setTooltip('每次舞台切换到当前这一屏都会执行');
        }
    };
    statement('copper_screen_switch', '切换到屏幕 %1', [valIn('SCENE')], flowColour,
        '立刻切换到指定编号的屏幕（1 开始），当前屏幕的其他脚本会停止');
    blockly.Blocks['copper_screen_is_current'] = {
        init(this: Any): void {
            this.jsonInit({
                message0: '当前屏幕是 %1',
                args0: [valIn('SCENE')],
                output: null,
                inputsInline: true,
                outputShape: 2
            });
            if (typeof this.setColour === 'function') this.setColour(eventColour);
            this.setTooltip('判断舞台现在是否在第 N 屏');
        }
    };
}

/** 把控制类积木文案改成 Copper 风格（中文短句）。 */
export function applyCopperBlockText(msg: Record<string, string>): void {
    // 当 … 时循环（替代 Scratch 的「重复执行直到 / 当…成立时重复执行」）
    msg.CONTROL_WHILE = t('当 %1 时循环', {_: '积木'});
    // gandi-blocks 里 repeat_until / wait_until 用的键名没有下划线
    msg.CONTROL_REPEATUNTIL = t('循环直到 %1', {_: '积木'});
    msg.CONTROL_WAITUNTIL = t('等到 %1 成立', {_: '积木'});
    msg.CONTROL_REPEAT_UNTIL = msg.CONTROL_REPEATUNTIL;
    msg.CONTROL_WAIT_UNTIL = msg.CONTROL_WAITUNTIL;
    msg.CONTROL_BREAK = t('跳出循环', {_: '积木'});
    msg.CONTROL_CONTINUE = t('继续下一轮', {_: '积木'});
    msg.CONTROL_WAIT = t('等待 %1 秒', {_: '积木'});
    msg.CONTROL_IF = t('如果 %1 那么', {_: '积木'});
    msg.CONTROL_IF_ELSE = t('如果 %1 那么', {_: '积木'});
    msg.CONTROL_ELSE = t('否则', {_: '积木'});
    // 事件帽子统一「当 …」起头
    msg.EVENT_WHENBROADCASTRECEIVED = t('当收到 %1', {_: '积木'});
    msg.EVENT_BROADCAST = t('发送 %1', {_: '积木'});
    msg.EVENT_BROADCASTANDWAIT = t('发送 %1 并等完', {_: '积木'});
    msg.EVENT_WHENTHISSPRITECLICKED = t('当 我被点击', {_: '积木'});
    msg.EVENT_WHENSTAGECLICKED = t('当 舞台被点击', {_: '积木'});
    msg.EVENT_WHENKEYPRESSED = t('当按下 %1 键', {_: '积木'});
    // 变量、列表、函数 三个分类也换成 Copper 的说法，不再出现「自制积木 / 建立一个变量」
    msg.NEW_VARIABLE = t('新建变量', {_: '积木'});
    msg.NEW_LIST = t('新建列表', {_: '积木'});
    msg.NEW_PROCEDURE = t('新建函数', {_: '积木'});
    msg.PROCEDURES_DEFINITION = t('定义函数 %1', {_: '积木'});
    msg.PROCEDURE_RETURN = t('返回 %1', {_: '积木'});
}