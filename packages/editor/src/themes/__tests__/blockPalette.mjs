/**
 * 积木配色的推导规则（themes/blockPalette.ts）。
 *
 *   node src/themes/__tests__/blockPalette.mjs
 *
 * 守的是对外承诺的那几条：所有内置类别和任意扩展颜色在高对比度 / 深色下字都看得清、
 * 描边分得出来；同一个本色永远得到同一套颜色；「默认」什么都不改。
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));

const load = async entry => {
    const {outputFiles} = await build({
        entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent'
    });
    return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
};

const P = await load(path.join(here, '../blockPalette.ts'));
const C = await load(path.join(here, '../colour.ts'));

/** Scratch 的类别本色（themes/model.ts 的 SCRATCH_CATEGORIES）。 */
const SCRATCH = {
    motion: '#4c97ff', looks: '#9966ff', sounds: '#cf63cf', control: '#ffab19', event: '#ffbf00',
    sensing: '#5cb1d6', interpolation: '#12b0c9', pen: '#0fbd8c', operators: '#59c059', data: '#ff8c1a',
    data_lists: '#ff661a', more: '#ff6680'
};
/** 扩展常见的颜色：很深的、很浅的、灰的、纯色、低饱和。 */
const EXTENSION = ['#0fbd8c', '#333366', '#1a1a1a', '#f5f5f5', '#808080', '#ff0000', '#00ff00', '#0000ff',
    '#ffff00', '#7a5c3e', '#2e8b57', '#9e9e9e', '#4b0082', '#ffc0cb', '#00ced1'];
/** 类别的次色：菜单槽（「造型 ▾」）是拿次色当本色上色的。 */
const SECONDARY = ['#4280d7', '#855cd6', '#c94fc9', '#ec9c13', '#e6ac00', '#47a8d1', '#ff8000', '#ff5500'];
const ALL = [...Object.values(SCRATCH), ...EXTENSION, ...SECONDARY];

const isHex = c => /^#[0-9A-F]{6}$/.test(c);
let n = 0;
const test = (name, fn) => {
    fn();
    n++;
    console.log(`ok - ${name}`);
};

test('默认配色不改任何颜色', () => {
    for (const c of ALL) {
        assert.equal(P.paintBlock('default', c), null);
    }
    assert.equal(P.paletteFields('default'), null);
    assert.equal(P.makePainter('default'), null);
});

test('认不出的颜色给 null，积木库按原色画', () => {
    assert.equal(P.paintBlock('contrast', 'not-a-colour'), null);
    assert.equal(P.paintBlock('dark', ''), null);
});

test('输出都是积木库认的大写 #RRGGBB', () => {
    for (const palette of ['contrast', 'vivid', 'dark']) {
        for (const c of ALL) {
            const p = P.paintBlock(palette, c);
            for (const key of ['primary', 'secondary', 'tertiary', 'text']) {
                assert.ok(isHex(p[key]), `${palette} ${c} ${key} = ${p[key]}`);
            }
            if (p.slot) {
                assert.ok(isHex(p.slot));
            }
        }
    }
});

test('所有配色都是白字，而且对填充和菜单槽都够清楚', () => {
    for (const palette of ['contrast', 'vivid', 'dark']) {
        for (const c of ALL) {
            const p = P.paintBlock(palette, c);
            assert.equal(p.text, '#FFFFFF', `${palette} ${c} 必须是白字`);
            assert.ok(C.contrast(p.text, p.primary) >= 4.8, `${palette} ${c} 白字对填充 ${p.primary}`);
            assert.ok(C.contrast(p.text, p.secondary) >= 4.5, `${palette} ${c} 白字对菜单槽 ${p.secondary}`);
        }
    }
});

test('浅色：白字不降饱和，深蓝紫变清亮的浅蓝', () => {
    for (const c of ALL) {
        const p = P.paintBlock('pastel', c);
        assert.equal(p.text, '#FFFFFF', `pastel ${c} 必须是白字`);
    }
    // 流程蓝紫 #4F6BFF 浅化后必须是天蓝（约 206–212°），不是发灰的淡紫。
    const flow = C.rgbToHsl(C.parseColour(P.paintBlock('pastel', '#4F6BFF').primary));
    assert.ok(flow.h >= 202 && flow.h <= 216, `流程蓝紫色相 ${flow.h.toFixed(1)}°`);
    assert.ok(flow.s >= 0.85, `流程蓝紫饱和度 ${flow.s.toFixed(2)}`);
    assert.ok(flow.l >= 0.72, `流程蓝紫不够浅 ${flow.l.toFixed(2)}`);
    // 深色态的原色（Scratch 蓝）也走同一档浅蓝，不再是蓝紫。
    const motion = C.rgbToHsl(C.parseColour(P.paintBlock('pastel', SCRATCH.motion).primary));
    assert.ok(motion.h >= 202 && motion.h <= 216, `Scratch motion 色相 ${motion.h.toFixed(1)}°`);
});

test('高对比度：白字对填充和菜单槽 ≥ 10:1，描边对填充 ≥ 3:1', () => {
    for (const c of ALL) {
        const p = P.paintBlock('contrast', c);
        assert.equal(p.text, '#FFFFFF');
        assert.ok(C.contrast(p.text, p.primary) >= P.CONTRAST_TEXT_MIN, `${c} → ${p.primary}`);
        assert.ok(C.contrast(p.text, p.secondary) >= P.CONTRAST_TEXT_MIN, `${c} → ${p.secondary}`);
        assert.ok(C.contrast(p.tertiary, p.primary) >= P.CONTRAST_STROKE_MIN, `${c}: ${p.tertiary} on ${p.primary}`);
        assert.ok(C.luminance(p.primary) < 0.2, `${c} 填充不够深 → ${p.primary}`);
    }
});

test('高对比度：彩色保持色相、灰色不凭空加颜色', () => {
    for (const c of Object.values(SCRATCH)) {
        const a = C.rgbToHsl(C.parseColour(c));
        const b = C.rgbToHsl(C.parseColour(P.paintBlock('contrast', c).primary));
        const dh = Math.min(Math.abs(a.h - b.h), 360 - Math.abs(a.h - b.h));
        assert.ok(dh < 6, `${c} 色相偏了 ${dh.toFixed(1)}°`);
        assert.ok(b.s >= 0.6, `${c} 饱和度 ${b.s.toFixed(2)}`);
    }
    const grey = C.rgbToHsl(C.parseColour(P.paintBlock('contrast', '#808080').primary));
    assert.ok(grey.s < 0.05);
});

test('深色：白字对填充 ≥ 7:1、对菜单槽 ≥ 4.5:1，描边对填充 ≥ 4.5:1', () => {
    for (const c of ALL) {
        const p = P.paintBlock('dark', c);
        assert.equal(p.text, '#FFFFFF');
        assert.ok(C.contrast(p.text, p.primary) >= P.DARK_TEXT_MIN, `${c}: ${p.text} on ${p.primary}`);
        assert.ok(C.contrast(p.text, p.secondary) >= P.DARK_TEXT_ON_MENU_MIN, `${c}: ${p.text} on ${p.secondary}`);
        assert.ok(C.contrast(p.tertiary, p.primary) >= P.DARK_STROKE_MIN, `${c}: ${p.tertiary} on ${p.primary}`);
    }
});

test('深色：填充是深底，凹槽比填充更深，菜单槽比填充亮', () => {
    for (const c of ALL) {
        const p = P.paintBlock('dark', c);
        assert.ok(C.luminance(p.primary) < 0.03, `${c} 填充不够深 ${p.primary}`);
        assert.ok(C.luminance(p.slot) < C.luminance(p.primary));
        assert.ok(C.luminance(p.secondary) > C.luminance(p.primary));
    }
});

test('深色：描边保留原色的色相', () => {
    for (const c of Object.values(SCRATCH)) {
        const a = C.rgbToHsl(C.parseColour(c));
        const p = P.paintBlock('dark', c);
        const b = C.rgbToHsl(C.parseColour(p.tertiary));
        const dh = Math.min(Math.abs(a.h - b.h), 360 - Math.abs(a.h - b.h));
        assert.ok(dh < 6, `${c} 描边色相偏了 ${dh.toFixed(1)}°`);
    }
});

test('同一个本色永远同一套颜色；推导只看本色，大小写无关', () => {
    for (const palette of ['contrast', 'vivid', 'dark']) {
        for (const c of ALL) {
            assert.deepEqual(P.paintBlock(palette, c), P.paintBlock(palette, c.toUpperCase()));
        }
        const fn = P.makePainter(palette);
        // 积木库会把三档都传进来，后两档不该影响结果
        assert.deepEqual(fn('#4C97FF', '#000000', '#FFFFFF'), P.paintBlock(palette, '#4c97ff'));
        assert.equal(fn('#4c97ff'), fn('#4C97FF'), '按本色缓存，同一个对象');
    }
});

test('不同类别配完之后仍然分得开', () => {
    for (const palette of ['contrast', 'vivid', 'dark']) {
        const keys = Object.keys(SCRATCH).filter(k => k !== 'pen' && k !== 'interpolation');
        const out = new Set(keys.map(k => P.paintBlock(palette, SCRATCH[k]).primary));
        assert.equal(out.size, keys.length, `${palette} 有两类撞色`);
    }
});

test('输入框：白字对底 ≥ 7:1', () => {
    for (const palette of ['contrast', 'vivid', 'dark']) {
        const f = P.paletteFields(palette);
        assert.equal(f.fieldText, '#FFFFFF');
        assert.ok(C.contrast(f.fieldText, f.field) >= 7);
    }
});

test('isBlockPalette 只认三种', () => {
    assert.ok(P.isBlockPalette('dark'));
    assert.ok(!P.isBlockPalette('Dark'));
    assert.ok(!P.isBlockPalette(null));
});

if (process.env.SHOW) {
    for (const palette of ['contrast', 'dark']) {
        console.log(palette);
        for (const [k, c] of Object.entries(SCRATCH)) {
            console.log(' ', k.padEnd(14), c, JSON.stringify(P.paintBlock(palette, c)));
        }
    }
}
console.log(`\n${n} 项全部通过`);
