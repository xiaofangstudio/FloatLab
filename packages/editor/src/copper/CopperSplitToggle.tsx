import React from 'react';
import {LuColumns2} from 'react-icons/lu';
import {t} from '@/i18n';
import {toggleCopperSplit, useCopperSplit} from './copperSplit';
import './copper-code.css';

/** 顶栏中间那排蓝色方块里的一个开关：开/关工作区的积木 + Copper 代码双栏。 */
const CopperSplitToggle: React.FC = () => {
    const on = useCopperSplit();
    return (
        <button
            type="button"
            className={`pb-item copper-split-toggle${on ? ' is-on' : ''}`}
            title={on ? t('关闭代码双栏（回到纯积木）') : t('积木 + Copper 代码双栏')}
            aria-label={t('积木 + Copper 代码双栏')}
            aria-pressed={on}
            onClick={toggleCopperSplit}
        >
            <LuColumns2 />
        </button>
    );
};

export default CopperSplitToggle;