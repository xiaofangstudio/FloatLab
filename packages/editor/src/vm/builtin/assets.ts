import catA from './cat-a.svg?raw';
import backdrop1 from './backdrop1.svg?raw';
import moo from './moo.svg?raw';
import {XIAOFANG_JPG_BASE64, XIAOFANG_LEGACY_JPG_BASE64} from './xiaofang';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

interface BuiltinAsset {
    /** The md5 of the bytes below, which is the id every project uses. */
    id: string;
    ext: string;
    svg?: string;
    /** 位图的 base64（不带 data: 前缀）。 */
    base64?: string;
    /** 'svg' 走 ImageVector/SVG，其余走 ImageBitmap。 */
    kind?: 'svg' | 'bitmap';
}

/** `costume1` of a new sprite, `backdrop1` of a new project, Moo, 小方（默认角色原图）。 */
export const BUILTIN: BuiltinAsset[] = [
    {id: 'bcf454acf82e4504149f7ffe07081dbc', ext: 'svg', svg: catA, kind: 'svg'},
    {id: 'cd21514d0531fdffb22204e0ec5ed84a', ext: 'svg', svg: backdrop1, kind: 'svg'},
    {id: '3b9d82418377858b9d35a52c3f95f47c', ext: 'svg', svg: moo, kind: 'svg'},
    // 小方默认素材：360×360 jpg（适配绘画区域），md5 63c6feaa0b5f372090d69de1a52c17cc
    {id: '63c6feaa0b5f372090d69de1a52c17cc', ext: 'jpg', base64: XIAOFANG_JPG_BASE64, kind: 'bitmap'},
    // 旧版 1083×1082 原图，确保已有作品按旧 md5 仍能读出素材
    {id: 'b24331686c84523ff9dc031717022b01', ext: 'jpg', base64: XIAOFANG_LEGACY_JPG_BASE64, kind: 'bitmap'}
];

const decodeBytes = (asset: BuiltinAsset): Uint8Array => {
    if (asset.svg !== undefined) {
        return new TextEncoder().encode(asset.svg);
    }
    const bin = atob(asset.base64 || '');
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
        out[i] = bin.charCodeAt(i);
    }
    return out;
};

export const cacheBuiltinAssets = (storage: Any): void => {
    for (const asset of BUILTIN) {
        const bitmap = asset.kind === 'bitmap';
        storage.builtinHelper._store(
            bitmap ? storage.AssetType.ImageBitmap : storage.AssetType.ImageVector,
            bitmap ? storage.DataFormat.JPG : storage.DataFormat.SVG,
            decodeBytes(asset),
            asset.id
        );
    }
};