import motionIcon from './icons/motion.svg?raw';
import looksIcon from './icons/looks.svg?raw';
import soundIcon from './icons/sound.svg?raw';
import eventsIcon from './icons/events.svg?raw';
import controlIcon from './icons/controls.svg?raw';
import sensingIcon from './icons/sensing.svg?raw';
import operatorsIcon from './icons/operators.svg?raw';
import interpolationIcon from './icons/interpolation.svg?raw';
import variablesIcon from './icons/variables.svg?raw';
import listsIcon from './icons/lists.svg?raw';
import functionsIcon from './icons/functions.svg?raw';
import tilemapIcon from './icons/tilemap.svg?raw';
import lightingIcon from './icons/lighting.svg?raw';
import particlesIcon from './icons/particles.svg?raw';
import physicsIcon from './icons/physics.svg?raw';
import textIcon from './icons/text.svg?raw';
import typesIcon from './icons/types.svg?raw';
import dictsIcon from './icons/dicts.svg?raw';
import listopsIcon from './icons/listops.svg?raw';
import higherOrderIcon from './icons/higherorder.svg?raw';
import pointersIcon from './icons/pointers.svg?raw';
import classesIcon from './icons/classes.svg?raw';
import sceneIcon from './icons/scene.svg?raw';
import animationIcon from './icons/animation.svg?raw';
import inputIcon from './icons/input.svg?raw';
import stdReIcon from './icons/std-re.svg?raw';
import stdDataIcon from './icons/std-data.svg?raw';
import stdTimeRandomIcon from './icons/std-time-random.svg?raw';
import stdNetOsIcon from './icons/std-net-os.svg?raw';
import stdUiIcon from './icons/std-ui.svg?raw';
import coGameIcon from './icons/cogame.svg?raw';
import coGame2Icon from './icons/cogame2.svg?raw';
import coGame3Icon from './icons/cogame3.svg?raw';
import coGlIcon from './icons/cogl.svg?raw';
import cmoIcon from './icons/cmo.svg?raw';
import commentIcon from './icons/comment.svg?raw';
import {buildCopperToolboxXml} from './copperToolbox';
import {focusedTarget} from './paletteFocus';
import {pinnedPaletteTarget} from './dynamicCategories';
import {applyToolboxPrefs} from './toolboxPrefs';
import {applyFoldGroups} from './foldGroups';
import {engine, targetById} from '@/vm/engine';
import {getTheme} from '@/theme';
import {currentTheme} from '@/themes/store';

/**
 * The palette's contents.
 *
 * The list of blocks is 2.0's (makeToolboxXml.js); what is decided here is
 * whose blocks they are and what they look like:
 *
 *   - the palette is built for one sprite at a time.  Scratch has one
 *     workspace, so "the sprite being edited" needs no explanation; here
 *     several workspaces are open at once and share this one palette, so the
 *     palette follows the workspace the user last worked in.  That is what
 *     makes "switch costume to" offer this sprite's costumes and not some
 *     other sprite's, and what hides the motion blocks when the stage is the
 *     one in front;
 *   - each category gets an icon, so the strip reads as a list of things
 *     rather than a column of coloured dots;
 *   - every extension the VM has loaded is appended as its own category, which
 *     is how an added extension shows up without a reload.
 */

/**
 * The icons are line drawings with the stroke colour written into them, and a
 * category icon reaches Blockly as a background-image URL -- so CSS cannot
 * restyle it and a white icon would be invisible in the light theme.  They are
 * imported as text and tinted here instead, which keeps one file per icon.
 */
/**
 * The colour category icons are drawn in, for anything that makes one.
 *
 * 读的是积木栏文字色那个令牌，所以自定义主题也跟；令牌没有（页面还没上样式）
 * 才按深浅猜一个。
 */
export const categoryInk = (): string => {
    const fromTheme = typeof document !== 'undefined'
        ? getComputedStyle(document.documentElement).getPropertyValue('--g-blocks-toolbox-text').trim()
        : '';
    return fromTheme || (getTheme() === 'light' ? '#575e75' : '#e6e9ef');
};

const tint = (svg: string): string =>
    'data:image/svg+xml;charset=utf8,' +
        encodeURIComponent(svg.replace(/#ffffff/gi, categoryInk()));

const CATEGORY_ICON_SOURCES: Record<string, string> = {
    motion: motionIcon,
    looks: looksIcon,
    sound: soundIcon,
    events: eventsIcon,
    control: controlIcon,
    comment: commentIcon,
    sensing: sensingIcon,
    interpolation: interpolationIcon,
    operators: operatorsIcon,
    // 变量和自制积木在 makeToolboxXml 里的 id 是 variables / myBlocks，不是
    // scratch-blocks 内部那套 data / more；两种都收下，免得以后又对不上。
    variables: variablesIcon,
    data: variablesIcon,
    lists: listsIcon,
    data_lists: listsIcon,
    myBlocks: functionsIcon,
    more: functionsIcon,
    text: textIcon,
    types: typesIcon,
    dicts: dictsIcon,
    listops: listopsIcon,
    higherorder: higherOrderIcon,
    pointers: pointersIcon,
    classes: classesIcon,
    // Copper 标准库 / COGame / COGL / CMO：全部使用同一套白色线条图标，不再回退成彩色圆点
    'std-re': stdReIcon,
    'std-data': stdDataIcon,
    'std-json': stdDataIcon,
    'std-time-random': stdTimeRandomIcon,
    'std-net-os': stdNetOsIcon,
    'std-ui': stdUiIcon,
    'std-math': operatorsIcon,
    cogame: coGameIcon,
    cogame2: coGame2Icon,
    cogame3: coGame3Icon,
    cogl: coGlIcon,
    cmo: cmoIcon,
    // 地图和引擎三件套的分类图标也和内置分类一样跟着主题染色，不用扩展自带的彩色小图
    gandiTilemap: tilemapIcon,
    gandiLighting: lightingIcon,
    gandiParticles: particlesIcon,
    gandiPhysics: physicsIcon,
    gandiScene: sceneIcon,
    gandiAnimation: animationIcon,
    gandiInput: inputIcon
};

/**
 * 积木栏 XML 里的分类 id 和内置图标的名字对不齐：makeToolboxXml 用 sound / events /
 * variables / myBlocks，scratch-blocks 内部另有 data / more 一套。主题里只认这一列
 * 规范名，其余都先折过来，免得用户换了「声音」的图标却因为写的是 sounds 而不生效。
 */
const CANONICAL_ICON_ID: Record<string, string> = {
    sounds: 'sound',
    event: 'events',
    data: 'variables',
    data_lists: 'lists',
    more: 'myBlocks'
};

/** 主题里能换图标的分类，界面照这个列。 */
export const CATEGORY_ICON_IDS = [
    'motion', 'looks', 'sound', 'events', 'control', 'comment', 'sensing', 'operators', 'variables', 'lists', 'myBlocks',
    'interpolation', 'text', 'types', 'dicts', 'listops', 'higherorder', 'pointers', 'classes',
    'std-re', 'std-data', 'std-time-random', 'std-net-os', 'std-ui', 'std-math',
    'cogame', 'cogame2', 'cogame3', 'cogl', 'cmo'
] as const;

/** 内置的那张图（已按当前主题的文字色染过），界面「恢复默认」用来做预览。 */
export const builtinCategoryIcon = (id: string): string => {
    const svg = CATEGORY_ICON_SOURCES[CANONICAL_ICON_ID[id] ?? id];
    return svg ? tint(svg) : '';
};

/**
 * 这个分类该用哪张图。主题给了就用主题的（data URL 直接当图用，不必再染 ——
 * 用户给的是一张成品图，染上去只会把它涂花）。
 */
const iconFor = (id: string): string | null => {
    const icons = currentTheme().categoryIcons;
    const custom = icons?.[id] ?? icons?.[CANONICAL_ICON_ID[id] ?? id];
    if (custom && custom.startsWith('data:image/')) {
        return custom;
    }
    const canon = CANONICAL_ICON_ID[id] ?? id;
    const svg = CATEGORY_ICON_SOURCES[id] ?? CATEGORY_ICON_SOURCES[canon];
    return svg ? tint(svg) : null;
};

const parse = (xml: string): Document =>
    new DOMParser().parseFromString(xml, 'text/xml');

/** 作品里有没有用过补帧那几块积木。 */
export const usesInterpolationBlocks = (): boolean => {
    const targets = engine.vm?.runtime?.targets ?? [];
    for (const target of targets) {
        const blocks = target?.blocks?._blocks;
        if (!blocks) {
            continue;
        }
        for (const id of Object.keys(blocks)) {
            if (String(blocks[id]?.opcode ?? '').startsWith('interpolation_')) {
                return true;
            }
        }
    }
    return false;
};

/**
 * 补帧那一类跟着作品设置走。
 *
 * 关掉之后如果作品里已经用过这些积木，类别要**留着** —— 否则工作区里那些积木就成了
 * 未知积木，作者再也拖不回来。从没用过才收起来，不占地方。
 */
const keepInterpolation = (): boolean =>
    Boolean(engine.vm?.runtime?.interpolationEnabled) || usesInterpolationBlocks();

/**
 * 积木栏里那几个「每帧走一步」的默认值，按作品帧率折算。
 *
 * 原版这些数字是按 30 帧写的：`移动 10 步` 放进「重复执行」是每秒 300 步。作品跑 60 帧
 * 时同一块积木就是每秒 600 步 —— 快了一倍。新作品默认 60 帧（见 vm/projectSettings），
 * 所以这里把默认值对半砍，`移动 5 步` 在 60 帧下正好还是每秒 300 步。
 *
 * 只动**积木栏里的默认值**：作品里已经摆好的积木一个都不碰，那是作者自己填的数。
 *
 * 表里只有会被放进循环里、一帧走一点的那几块。「在 () 秒内滑行到」这类按时间算的本来
 * 就和帧率无关，不在其中。
 */
const PER_FRAME_DEFAULTS: Array<[string, string]> = [
    ['motion_movesteps', 'STEPS'],
    ['motion_turnright', 'DEGREES'],
    ['motion_turnleft', 'DEGREES'],
    ['motion_changexby', 'DX'],
    ['motion_changeyby', 'DY'],
    ['looks_changesizeby', 'CHANGE'],
    ['looks_changeeffectby', 'CHANGE']
];

const scalePerFrameDefaults = (root: Element): void => {
    // 帧率 0 是「跟着屏幕刷新」，绝大多数屏幕是 60
    const framerate = engine.vm?.runtime?.frameLoop?.framerate || 60;
    const factor = 30 / framerate;
    if (!Number.isFinite(factor) || factor === 1) {
        return;
    }
    for (const [type, input] of PER_FRAME_DEFAULTS) {
        for (const block of Array.from(root.querySelectorAll(`block[type="${type}"]`))) {
            const field = block.querySelector(`value[name="${input}"] > shadow > field[name="NUM"]`);
            const value = Number(field?.textContent);
            if (!field || !Number.isFinite(value)) {
                continue;
            }
            // 折算完留两位小数就够：15 度在 60 帧下是 7.5，不是 7.4999
            field.textContent = String(Math.round(value * factor * 100) / 100);
        }
    }
};

/** Give each category the icon that belongs to it, tinted for the theme. */
const decorate = (xml: string): string => {
    const root = parse(xml).documentElement;
    scalePerFrameDefaults(root);
    const keep = keepInterpolation();
    for (const category of [...root.querySelectorAll('category')]) {
        const id = category.getAttribute('id') ?? '';
        if (id === 'interpolation' && !keep) {
            category.parentNode?.removeChild(category);
            continue;
        }
        const icon = iconFor(id);
        if (icon) {
            category.setAttribute('iconURI', icon);
        }
    }
    return new XMLSerializer().serializeToString(root);
};

/**
 * The target whose costumes, sounds and blocks the palette should offer: the
 * workspace last worked in, and failing that whatever the VM is editing.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
/**
 * 正在为哪个积木栏工作区生成内容。
 *
 * buildToolboxXml 一路调下去的函数只会问 paletteTarget()，没有地方把积木栏
 * 工作区传进去；钉死的积木栏（内置模式）要的是自己的角色，不是最后点过的那个，
 * 所以生成前把工作区放在这里，生成完拿掉。
 */
let building: any = null;

export const withPalette = <T>(paletteWorkspace: any, fn: () => T): T => {
    const was = building;
    building = paletteWorkspace;
    try {
        return fn();
    } finally {
        building = was;
    }
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const paletteTarget = (paletteWorkspace?: any): any => {
    const {runtime} = engine.vm;
    const pinned = pinnedPaletteTarget(paletteWorkspace ?? building);
    const focused = pinned ?? focusedTarget();
    // 编辑场景可以是休眠的，它的角色不在 runtime.targets 里
    const wanted = focused && targetById(focused);
    return wanted || engine.vm.editingTarget || runtime.getTargetForStage();
};

/** The name shown on the palette panel, so it is clear whose blocks these are. */
export const paletteTargetName = (): string => {
    const target = paletteTarget();
    return target ? target.getName() : '';
};

/**
 * The palette as it should be shown: the project's blocks, arranged as the
 * user has arranged them (blocks/toolboxPrefs), with the collapsed groups
 * folded away (blocks/foldGroups).
 *
 * 折叠放在排序之后：排序偏好是按「分类里第几块同名积木」记的（control_stop#1），
 * 先把折起的那些积木抽掉会让编号错位，把用户排好的顺序悄悄搅乱。
 */
export const buildToolboxXml = (): string =>
    applyFoldGroups(buildArrangedToolboxXml());

/**
 * 同一份积木栏，但没有折叠。
 *
 * 搜索要在**全部**积木里搜 —— 折起来的组只是没在铺出来，不是不存在，搜「卸载」
 * 却搜不到「卸载所有闲置场景」会让人以为这块积木没了。
 */
export const buildArrangedToolboxXml = (): string => applyToolboxPrefs(
    buildStockToolboxXml(), categoryInk());

/**
 * The palette as the project describes it, before any of that is applied.
 *
 * The settings page reads this one: it has to be able to show a block that is
 * currently hidden, which the arranged version by definition does not contain.
 */
export const buildStockToolboxXml = (): string => {
    const target = paletteTarget();
    const stage = engine.vm.runtime.getTargetForStage();
    if (!target || !stage) {
        return decorate(buildCopperToolboxXml({isStage: true, costumeName: '', backdropName: ''}));
    }

    const costumes = target.getCostumes();
    const stageCostumes = stage.getCostumes();
    const built = buildCopperToolboxXml({
        isStage: Boolean(target.isStage),
        costumeName: costumes.length > 0 ? costumes[costumes.length - 1].name : '',
        backdropName: stageCostumes.length > 0 ? stageCostumes[stageCostumes.length - 1].name : ''
    });

    // 旧引擎扩展（光照 / 粒子 / 物理 / 场景 / 地图 / 动画 / 输入）的分类不再露出：
    // 相同能力已经换成 Copper 标准库与 COGame 2D / 3D / COGL / CMO。旧作品里的扩展积木照常编译运行。
    return decorate(built);
};
