/**
 * The assets the editor cannot open without, carried rather than fetched.
 *
 * A new project is a stage with `backdrop1` on it and Moo standing on it; a new
 * sprite is an empty costume, which is `backdrop1`'s bytes again (Scratch does
 * the same).  The cat is carried for the projects that still name it.  None of
 * the three is in the .sb3 -- they are named by md5
 * like any other asset -- so each was a network round trip on the actions a
 * user takes most often, and the first two happen before the editor has
 * finished starting.  Together they are 20 KB: smaller than the requests that
 * fetched them.
 *
 * They go into storage's builtin helper, which is the first place `load` looks
 * and the only one that answers without a promise on the wire.  The ids are the
 * real md5s of these exact bytes -- checked, not assumed -- so a project that
 * names them, one saved elsewhere or one made here, finds them already in hand.
 * Anything else still goes to the network as before; see assetHosts.
 */

import {tm} from '@/i18n';

import {BUILTIN} from './assets';
export {cacheBuiltinAssets} from './assets';

/** Scratch 的猫。新角色不再用它（见下面的 BLANK_COSTUME），留着给还引用它的地方。 */
export const CAT_COSTUME = {
    name: tm('造型1'),
    dataFormat: 'svg',
    assetId: BUILTIN[0].id,
    md5ext: `${BUILTIN[0].id}.svg`,
    rotationCenterX: 48,
    rotationCenterY: 50
};

/**
 * 空白造型：「画一个新角色」「空白角色」新建出来的那一张，见 vm/sprites。
 *
 * 和原版 Scratch 的 `emptyCostume` 一样：字节就是下面 backdrop1 那张 2×2 的空 SVG
 * （viewBox 从 -1 起，所以旋转中心 (0, 0) 正好在图中间），不发任何请求。
 */
export const BLANK_COSTUME = {
    name: tm('造型1'),
    dataFormat: 'svg',
    assetId: BUILTIN[1].id,
    md5ext: `${BUILTIN[1].id}.svg`,
    bitmapResolution: 1,
    rotationCenterX: 0,
    rotationCenterY: 0
};

/** The empty backdrop, as a new project's only one; see vm/engine. */
export const DEFAULT_BACKDROP = {
    name: 'backdrop1',
    dataFormat: 'svg',
    assetId: BUILTIN[1].id,
    md5ext: `${BUILTIN[1].id}.svg`,
    rotationCenterX: 240,
    rotationCenterY: 180
};

/**
 * Moo：Gandi 2.0 新作品里站在舞台上的那个形象。
 *
 * 旋转中心是 122.27 × 198.79 那张图的正中，抄的是 Gandi 2.0 自己的默认工程
 * （`gandi-gui/src/@xigua/lib/default-project/project-data.js`），不是估的。
 */
export const MOO_COSTUME = {
    name: tm('造型1'),
    dataFormat: 'svg',
    assetId: BUILTIN[2].id,
    md5ext: `${BUILTIN[2].id}.svg`,
    bitmapResolution: 1,
    rotationCenterX: 61.086482371673526,
    rotationCenterY: 99.39553372576503
};

/** 小方：COPPER2 新作品里站在舞台上的主角（用户提供的原图，未重绘）。 */
export const XIAOFANG_COSTUME = {
    name: tm('小方'),
    dataFormat: 'jpg',
    assetId: BUILTIN[3].id,
    md5ext: `${BUILTIN[3].id}.jpg`,
    bitmapResolution: 1,
    // 360×360 素材，旋转中心取图正中。
    rotationCenterX: 180,
    rotationCenterY: 180
};

/**
 * 新作品自带的那个角色（小方）。
 * 360×360 素材，默认 45% 显示（约 162×162，与原 1083px 素材 15% 的舞台观感一致）。
 */
export const DEFAULT_SPRITE = {
    name: tm('小方'),
    isStage: false,
    x: 0,
    y: 0,
    size: 45,
    direction: 90,
    visible: true,
    draggable: false,
    rotationStyle: 'all around',
    currentCostume: 0,
    costumes: [XIAOFANG_COSTUME],
    sounds: [],
    blocks: {},
    variables: {},
    lists: {},
    broadcasts: {},
    comments: {},
    volume: 100,
    layerOrder: 1
};
