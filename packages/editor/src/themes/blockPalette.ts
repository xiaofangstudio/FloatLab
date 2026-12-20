/**
 * 积木配色：高对比度 / 深色这类「一套规则换掉所有积木颜色」的预设。
 *
 * 和类别色的关系：类别色（主题里自定义的或 Scratch 原色）是**起点**，配色是叠在上面的
 * 一层推导 —— 积木库给每块积木上色时把它原本的颜色交过来，这里按规则换成配色下的
 * 颜色。内置分类和扩展积木走的是同一条路（gandi-blocks 的 `Block.setPaint`），所以扩展
 * 自己在 getInfo 里声明的颜色也按同一套规则换，不用一个个扩展去配。
 *
 * 推导只看本色（第一档）：积木库里有好几处把「现在的颜色」或父积木的深色原样传回来
 * 重新上色，只认本色才不会被这些调用带偏，同一个本色永远得到同一套颜色。
 *
 * FloatLab 的积木配色承诺：**所有积木上的字永远是白色**。
 *
 * - 高对比度：同色相、高饱和度的深色实心填充，白字对填充和菜单槽至少 10:1（AAA 是 7:1）；
 *   描边用同色相的亮色，和填充至少 3:1。
 * - 现代（vivid）：彩色卡片式的实心积木，白字对填充至少 4.8:1，黄色自然压成暖金/琥珀。
 * - 深色：近黑的同色相填充，白字对填充至少 7:1、对菜单槽至少 4.5:1；描边保留本色色相。
 *
 * 这个文件不碰 DOM、不碰积木库，单测在 __tests__/blockPalette.mjs。
 */

import {contrast, hslToRgb, parseColour, rgbToHsl, toHex} from './colour';

export const BLOCK_PALETTES = ['default', 'contrast', 'dark', 'vivid', 'pastel'] as const;
export type BlockPalette = typeof BLOCK_PALETTES[number];

export const isBlockPalette = (v: unknown): v is BlockPalette =>
    typeof v === 'string' && (BLOCK_PALETTES as readonly string[]).includes(v);

/** 一块积木在配色下的颜色。键名是积木库认的那几个（Block.setPaint）。 */
export interface BlockPaint {
    /** 身体 */
    primary: string;
    /** 菜单槽（下拉影子）的底，悬停 */
    secondary: string;
    /** 描边 */
    tertiary: string;
    /** 积木上的字 */
    text: string;
    /** 空着的布尔凹槽；不给就用描边色 */
    slot?: string;
}

/** 输入框（数字 / 文本那种白色椭圆）的底色和字色。 */
export interface FieldPaint {
    field: string;
    fieldText: string;
}

/* 阈值：改它们之前先跑单测，看全部内置类别还过不过。 */
export const CONTRAST_TEXT_MIN = 10;
export const CONTRAST_STROKE_MIN = 3;
export const DARK_TEXT_MIN = 7;
export const DARK_TEXT_ON_MENU_MIN = 4.5;
export const DARK_STROKE_MIN = 4.5;

const WHITE = '#FFFFFF';

const hex = (h: number, s: number, l: number): string =>
    toHex({...hslToRgb(h, s, l), a: 1}).toUpperCase();

/**
 * 从 l 起往 step 的方向挪亮度，直到 ok 为真或到头。到头了就给到头的那个 ——
 * 调用方的阈值都选在到头之前一定满足的位置（纯白对黑 21:1，纯黑对白 21:1）。
 */
const walkL = (h: number, s: number, l: number, step: number, ok: (c: string) => boolean): string => {
    let x = l;
    for (let i = 0; i < 200; i++) {
        const c = hex(h, s, x);
        if (ok(c)) {
            return c;
        }
        const next = x + step;
        if (next < 0 || next > 1) {
            return hex(h, s, step > 0 ? 1 : 0);
        }
        x = next;
    }
    return hex(h, s, x);
};

/**
 * 灰（饱和度很低）的颜色不加饱和度：加了就凭空多出一个色相。
 * 阈值取 0.25：像注释块 #64748B（S≈0.17）这种带一点蓝调的板岩灰也算灰，
 * 不能被高饱和规则拽成蓝色。
 */
const GREY_SATURATION = 0.25;
const vivid = (s: number, floor: number): number => (s < GREY_SATURATION ? s : Math.max(s, floor));

const contrastPaint = (h: number, s: number, l: number): BlockPaint => {
    const sat = vivid(s, 0.7);
    // 高对比度也用白字：从比原色略深的位置往下压，直到白字对填充 ≥ 10:1（AAA 是 7:1）。
    const start = Math.min(0.42, Math.max(0.22, l * 0.72));
    const primary = walkL(h, sat, start, -0.01, c => contrast(WHITE, c) >= CONTRAST_TEXT_MIN);
    const pl = rgbToHsl(parseColour(primary)!).l;
    const secondary = walkL(h, sat, Math.max(0.08, pl * 0.72), -0.01, c => contrast(WHITE, c) >= CONTRAST_TEXT_MIN);
    const tertiary = walkL(h, sat, Math.min(0.86, pl + 0.24), 0.01, c => contrast(c, primary) >= CONTRAST_STROKE_MIN);
    return {primary, secondary, tertiary, text: WHITE};
};

/**
 * 现代暗色：彩色卡片式的实心积木 —— 比近黑方案更饱和、更亮，白字对比度仍 ≥ 4.8。
 * 先按色相取一个中等明度的彩底，再用白字对比度往下压到安全的明度（黄色这类亮色相
 * 自然会被压成暖金/琥珀，而不是脏橄榄色），描边只是同色相提亮一档，不抢眼。
 */
const vividPaint = (h: number, s: number, l: number): BlockPaint => {
    const soft = Math.min(vivid(s, 0.5), 0.72);
    const start = Math.max(0.34, Math.min(0.44, l));
    const primary = walkL(h, soft, start, -0.01, c => contrast(WHITE, c) >= 4.8);
    const pl = rgbToHsl(parseColour(primary)!).l;
    const secondary = hex(h, soft, Math.max(0.16, pl * 0.78));
    const tertiary = hex(h, soft, Math.min(0.62, pl + 0.16));
    const slot = hex(h, soft, Math.max(0.12, pl * 0.55));
    return {primary, secondary, tertiary, text: WHITE, slot};
};

/**
 * 浅色·明亮浅色（pastel）：用户要的「浅蓝色」不是「降饱和的灰淡色」——保留（甚至守住）
 * 饱和度，只把明度抬到浅色区；蓝紫（215°–255°）压到天蓝区，深蓝紫积木改完是清亮的
 * 浅蓝色，而不是发灰的淡紫色。字仍然是白色（FloatLab 硬承诺），用一层淡淡的投影托住。
 * 灰颜色不凭空加饱和。
 */
const pastelPaint = (h: number, s: number, l: number): BlockPaint => {
    // 灰色积木（注释块、板岩灰分类）：保持中性灰，别被浅色规则提亮成白蒙蒙一片，
    // 也别被高饱和规则染色；用白字对板岩灰的固定对比度。
    if (s < GREY_SATURATION) {
        return {primary: '#64748B', secondary: '#475569', tertiary: '#94A3B8', text: WHITE, slot: '#475569'};
    }
    const soft = s < 0.12 ? s : Math.min(0.95, Math.max(s, 0.8));
    // 深蓝紫（流程 #4F6BFF ≈ 230°）压到天蓝约 208°，不再发紫；普通蓝也统一到清爽的浅蓝。
    const hue = h >= 215 && h <= 255 ? 206 + (h - 215) * 0.14 : h;
    const lift = (x: number, lo = 0.72): number => Math.min(0.88, Math.max(lo, x));
    const primary = hex(hue, soft, lift(0.775 + (l - 0.5) * 0.04, 0.74));
    const pl = rgbToHsl(parseColour(primary)!).l;
    const secondary = hex(hue, soft, lift(pl - 0.05));
    const tertiary = hex(hue, soft, lift(pl + 0.075));
    const slot = hex(hue, soft, lift(pl - 0.09, 0.66));
    return {primary, secondary, tertiary, text: WHITE, slot};
};

const darkPaint = (h: number, s: number, l: number): BlockPaint => {
    const tint = Math.min(s, 0.45);
    const primary = hex(h, tint, 0.12);
    const secondary = hex(h, tint, 0.2);
    const slot = hex(h, tint, 0.06);
    const sat = vivid(s, 0.6);
    const tertiary = walkL(h, sat, Math.max(l, 0.35), 0.01, c => contrast(c, primary) >= DARK_STROKE_MIN);
    return {primary, secondary, tertiary, text: WHITE, slot};
};

/**
 * 一块积木在这套配色下的颜色。`default` 或认不出的颜色给 null（积木库就按原色画）。
 * 次色、深色这两个参数不参与推导，见文件头。
 */
export const paintBlock = (palette: BlockPalette, primary: string): BlockPaint | null => {
    if (palette === 'default') {
        return null;
    }
    const c = parseColour(primary);
    if (!c) {
        return null;
    }
    const {h, s, l} = rgbToHsl(c);
    if (palette === 'contrast') {
        return contrastPaint(h, s, l);
    }
    if (palette === 'pastel') {
        return pastelPaint(h, s, l);
    }
    return palette === 'vivid' ? vividPaint(h, s, l) : darkPaint(h, s, l);
};

/** 输入框的配色。`default` 给 null：用主题自己的（配色页推导或高级页钉死的）。 */
export const paletteFields = (palette: BlockPalette): FieldPaint | null => {
    if (palette === 'contrast') {
        return {field: '#111A29', fieldText: '#FFFFFF'};
    }
    if (palette === 'dark') {
        return {field: '#2A2C33', fieldText: '#FFFFFF'};
    }
    if (palette === 'vivid') {
        return {field: '#111A29', fieldText: '#FFFFFF'};
    }
    return null;
};

/**
 * 交给积木库的配色函数（`Blockly.Block.setPaint`）。按本色缓存：一个作品里颜色就那么
 * 几十种，积木却可能上万块。
 */
export const makePainter = (palette: BlockPalette): ((primary: string) => BlockPaint | null) | null => {
    if (palette === 'default') {
        return null;
    }
    const cache = new Map<string, BlockPaint | null>();
    return (primary: string) => {
        const key = String(primary).toUpperCase();
        let hit = cache.get(key);
        if (hit === undefined) {
            hit = paintBlock(palette, key);
            cache.set(key, hit);
        }
        return hit;
    };
};
