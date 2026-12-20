import React from 'react';

/**
 * FloatLab 品牌标：只留 FloatLab 字标，不再带蓝色方块。
 * 字跟文字色走；版本号不再单独摆放（原来的「2」是口误，已撤掉）。
 */
const BrandLogo: React.FC = () => (
    <span className="app-brand-logo app-brand-word" role="img" aria-label="FloatLab">
        <span className="app-brand-name" aria-hidden="true">FloatLab</span>
    </span>
);

export const BrandVersion: React.FC = () => null;

export default BrandLogo;