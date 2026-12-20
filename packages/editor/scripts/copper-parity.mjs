/**
 * Copper 积木一致性审计：
 *   1. 积木栏里出现的每个积木都是 copper_*（除了影子数字 / 文本块）；
 *   2. 每个 copper_* 积木在编译器里都有实现（case 或别名映射，标准库走通用分发）；
 *   3. 五个 Copper 事件帽子编译后都归一化成 scratch-vm 触发的帽子 opcode，保证真能跑起来。
 *
 * 用法：node scripts/copper-parity.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const editorDir = path.resolve(here, '..');
const srcDir = path.join(editorDir, 'src');
const require = createRequire(path.join(editorDir, 'package.json'));
const esbuild = require('esbuild');

const loadTs = async (file) => {
    const result = await esbuild.build({
        entryPoints: [path.join(srcDir, file)],
        bundle: true, write: false, format: 'esm', platform: 'node', target: 'node20', logLevel: 'silent'
    });
    const code = result.outputFiles[0].text;
    return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};

const stdlib = await loadTs('blocks/copperStdlib.ts');
const compiler = await loadTs('copper/compile.ts');

const toolboxSrc = fs.readFileSync(path.join(srcDir, 'blocks', 'copperToolbox.ts'), 'utf8');
const paletteOps = [
    ...[...toolboxSrc.matchAll(/\bblock\('([a-z0-9_]+)'/g)].map(m => m[1]),
    ...[...toolboxSrc.matchAll(/proxyBlock\('(?:stmt|out)',\s*'[^']*',\s*'#[0-9A-Fa-f]+',\s*'([a-z0-9_]+)'/g)].map(m => m[1])
];
const stdOps = Object.keys(stdlib.STDLIB_BY_TYPE);
const allPalette = [...new Set([...paletteOps, ...stdOps])];

const nonCopper = allPalette.filter(op => !op.startsWith('copper_'));
if (nonCopper.length) {
    console.error('✗ 积木栏里还有非 Copper 积木：', nonCopper);
    process.exit(1);
}

// 从编译器源码里拿 case 标签与别名表
const compileSrc = fs.readFileSync(path.join(srcDir, 'copper', 'compile.ts'), 'utf8');
const cases = new Set([...compileSrc.matchAll(/\bcase '([a-z0-9_]+)':/g)].map(m => m[1]));
const aliasBlock = /const COPPER_ALIASES: Record<string, string> = \{([\s\S]*?)\n\};/.exec(compileSrc)?.[1] ?? '';
const aliases = Object.fromEntries([...aliasBlock.matchAll(/^\s*([a-z0-9_]+):\s*'([a-z0-9_]+)'/gm)].map(m => [m[1], m[2]]));
// 编译器里还有 `if (op === 'xxx')` 分支、事件帽子集合、以及顶层类/方法声明块，单独收集。
const ifOps = new Set([...compileSrc.matchAll(/op === '([a-z0-9_]+)'/g)].map(m => m[1]));
const hatBlock = /const HAT_OPCODES = new Set\(\[([\s\S]*?)\]\);/.exec(compileSrc)?.[1] ?? '';
const hatOps = new Set([...hatBlock.matchAll(/'([a-z0-9_]+)'/g)].map(m => m[1]));
const specialDecl = new Set(['copper_class_def', 'copper_class_field', 'copper_method_def']);

const unsupported = [];
for (const op of specialDecl) {
    if (!compileSrc.includes(`'${op}'`)) unsupported.push(op);
}
for (const op of allPalette) {
    if (stdlib.STDLIB_BY_TYPE[op]) continue;
    const resolved = aliases[op] ?? op;
    if (!cases.has(resolved) && !ifOps.has(resolved) && !hatOps.has(resolved) && !specialDecl.has(op)) {
        unsupported.push(`${op}${resolved !== op ? ` → ${resolved}` : ''}`);
    }
}
if (unsupported.length) {
    console.error('✗ 积木栏里有编译器不认识的 Copper 积木：', unsupported);
    process.exit(1);
}

// 事件帽子：Copper 名字编译后必须落到 scratch-vm 实际触发的那几个帽子 opcode 上
const hatPairs = [
    ['copper_event_when_flag', 'event_whenflagclicked'],
    ['copper_event_when_broadcast', 'event_whenbroadcastreceived'],
    ['copper_event_when_sprite_click', 'event_whenthisspriteclicked'],
    ['copper_event_when_stage_click', 'event_whenstageclicked'],
    ['copper_event_when_key', 'event_whenkeypressed']
];
const hatProblems = [];
for (const [copperOp, canonical] of hatPairs) {
    const target = {
        isStage: false,
        blocks: {
            _blocks: {
                hat: {id: 'hat', opcode: copperOp, topLevel: true, parent: null, next: null, inputs: {}, fields: {}},
                end: {id: 'end', opcode: 'copper_stop', topLevel: false, parent: 'hat', next: null, inputs: {}, fields: {}}
            }
        }
    };
    const compiled = compiler.compileTarget(target);
    const found = compiled.hats[0];
    if (!found || found.opcode !== canonical) {
        hatProblems.push(`${copperOp} → ${found?.opcode ?? '没编出帽子'}（期望 ${canonical}）`);
    }
}

// 全量积木数
const blockDefs = new Set(allPalette.filter(op => !stdlib.STDLIB_BY_TYPE[op]));
const result = {
    ok: hatProblems.length === 0,
    toolboxBlocks: allPalette.length,
    coreBlocks: blockDefs.size,
    stdlibBlocks: stdOps.length,
    aliases: Object.keys(aliases).length,
    unsupported,
    hatProblems
};
console.log(JSON.stringify(result, null, 2));
if (hatProblems.length) process.exit(1);