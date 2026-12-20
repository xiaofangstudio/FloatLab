import gandiSceneIcon from './library/gandiScene/gandiScene.svg';
import gandiSceneInset from './library/gandiScene/gandiScene-small.svg';
import gandiTilemapIcon from './library/gandiTilemap/gandiTilemap.svg';
import gandiTilemapInset from './library/gandiTilemap/gandiTilemap-small.svg';
import gandiAnimationIcon from './library/gandiAnimation/gandiAnimation.svg';
import gandiAnimationInset from './library/gandiAnimation/gandiAnimation-small.svg';
import gandiInputIcon from './library/gandiInput/gandiInput.svg';
import gandiInputInset from './library/gandiInput/gandiInput-small.svg';
import gandiLightingIcon from './library/gandiLighting/gandiLighting.svg';
import gandiLightingInset from './library/gandiLighting/gandiLighting-small.svg';
import gandiParticlesIcon from './library/gandiParticles/gandiParticles.svg';
import gandiParticlesInset from './library/gandiParticles/gandiParticles-small.svg';
import gandiPhysicsIcon from './library/gandiPhysics/gandiPhysics.svg';
import gandiPhysicsInset from './library/gandiPhysics/gandiPhysics-small.svg';
import customCover from './library/custom/cover.jpg';
import {tm} from '@/i18n';
import {assetUrl} from '@/embed/assetBase';

/**
 * FloatLab 只保留引擎层能力（光照 / 粒子 / 物理 / 场景 / 地图 / 动画 / 输入）。
 * Scratch 官方扩展（音乐、画笔、视频侦测、硬件扩展等）已经从 VM 和积木栏里删掉。
 */
export type ExtensionTag =
    | 'scratch' | 'gandi' | 'developer' | 'custom' | 'developing' | 'experimental';

export interface ExtensionEntry {
    id: string;
    name: string;
    description: string;
    iconURL: string;
    insetIconURL?: string;
    collaborator?: string;
    collaborators?: Array<{name: string; url?: string}>;
    bluetoothRequired?: boolean;
    internetConnectionRequired?: boolean;
    helpLink?: string;
    tag: ExtensionTag;
    promptForUrl?: boolean;
    extensionURL?: string;
    docURL?: string;
    hidden?: boolean;
}

// VM 只认绝对地址（http / https / data）；相对的 /engine/… 会被当成扩展 id 去找，报「Extension not found」
const ENGINE_BASE = assetUrl('engine/');

// kukemc 的署名：引擎三件套和场景、插值、地图都用它。
const KUKEMC = {name: 'kukemc', url: 'https://github.com/kukemc'};

/* 引擎三件套的署名。 */
const ENGINE_AUTHORS = [
    {name: tm('白猫'), url: 'https://github.com/little-starts'},
    KUKEMC
];

export const ENGINE_EXTENSIONS: ExtensionEntry[] = [
    {
        id: 'gandiLighting',
        name: tm('光照'),
        description: tm('点光、聚光、日月光，支持软阴影与法线贴图，适用于横版和俯视。光源装配在物体上，克隆体自动继承。'),
        iconURL: gandiLightingIcon,
        insetIconURL: gandiLightingInset,
        collaborator: tm('白猫'),
        collaborators: ENGINE_AUTHORS,
        tag: 'gandi',
        extensionURL: `${ENGINE_BASE}gandi-lighting.js`
    },
    {
        id: 'gandiParticles',
        name: tm('粒子'),
        description: tm('发射器、拖尾、弹幕，可与光照联动。发射器装配在物体上。'),
        iconURL: gandiParticlesIcon,
        insetIconURL: gandiParticlesInset,
        collaborator: tm('白猫'),
        collaborators: ENGINE_AUTHORS,
        tag: 'gandi',
        extensionURL: `${ENGINE_BASE}gandi-particles.js`
    },
    {
        id: 'gandiPhysics',
        name: tm('物理'),
        description: tm('刚体、关节、液体、软体、绳。碰撞体装配在物体上。'),
        iconURL: gandiPhysicsIcon,
        insetIconURL: gandiPhysicsInset,
        collaborator: tm('白猫'),
        collaborators: ENGINE_AUTHORS,
        tag: 'gandi',
        extensionURL: `${ENGINE_BASE}gandi-physics.js`
    }
];

/** Gandi 引擎自带的四套内建积木：新建作品时 engine.ts 直接按 id 装好。 */
export const BUILTIN: ExtensionEntry[] = [
    {
        id: 'gandiScene',
        name: tm('场景'),
        description: tm('多场景管理与场景切换。'),
        iconURL: gandiSceneIcon,
        insetIconURL: gandiSceneInset,
        collaborator: 'kukemc',
        collaborators: [KUKEMC],
        tag: 'gandi'
    },
    {
        id: 'gandiTilemap',
        name: tm('地图'),
        description: tm('瓦片地图与碰撞。'),
        iconURL: gandiTilemapIcon,
        insetIconURL: gandiTilemapInset,
        collaborator: 'kukemc',
        collaborators: [KUKEMC],
        tag: 'gandi'
    },
    {
        id: 'gandiAnimation',
        name: tm('动画'),
        description: tm('逐帧动画与时间轴。'),
        iconURL: gandiAnimationIcon,
        insetIconURL: gandiAnimationInset,
        collaborator: 'kukemc',
        collaborators: [KUKEMC],
        tag: 'gandi'
    },
    {
        id: 'gandiInput',
        name: tm('输入'),
        description: tm('按动作读输入：一套脚本同时支持键盘、鼠标和手柄。'),
        iconURL: gandiInputIcon,
        insetIconURL: gandiInputInset,
        collaborator: 'kukemc',
        collaborators: [KUKEMC],
        tag: 'gandi'
    },
    ...ENGINE_EXTENSIONS
];

/** 问用户要一个地址或 id，而不是加载某个已知的扩展。 */
export const FROM_URL: ExtensionEntry = {
    id: '',
    name: tm('自定义扩展'),
    description: tm('按网址加载扩展。'),
    iconURL: customCover,
    internetConnectionRequired: true,
    promptForUrl: true,
    tag: 'custom'
};