import projectData from './project-data';

/* eslint-disable import/no-unresolved */
import overrideDefaultProject from '!!arraybuffer-loader!./override-default-project.sb3';
import backdrop from '!!raw-loader!./cd21514d0531fdffb22204e0ec5ed84a.svg';
import costume1 from '!!raw-loader!./dango-cat.svg';
import {XIAOFANG_PNG, WALLPAPER_STAGE_PNG, decodePng} from './asset-data';
/* eslint-enable import/no-unresolved */
import {TextEncoder} from '../tw-text-encoder';

const defaultProject = translator => {
    if (overrideDefaultProject.byteLength > 0) {
        return [{
            id: 0,
            assetType: 'Project',
            dataFormat: 'JSON',
            data: overrideDefaultProject
        }];
    }

    let _TextEncoder;
    if (typeof TextEncoder === 'undefined') {
        _TextEncoder = require('text-encoding').TextEncoder;
    } else {
        _TextEncoder = TextEncoder;
    }
    const encoder = new _TextEncoder();

    const projectJson = projectData(translator);
    return [{
        id: 0,
        assetType: 'Project',
        dataFormat: 'JSON',
        data: JSON.stringify(projectJson)
    }, {
        id: 'cd21514d0531fdffb22204e0ec5ed84a',
        assetType: 'ImageVector',
        dataFormat: 'SVG',
        data: encoder.encode(backdrop)
    }, {
        id: '927d672925e7b99f7813735c484c6922',
        assetType: 'ImageVector',
        dataFormat: 'SVG',
        data: encoder.encode(costume1)
    }, {
        id: '9289ce31a5b7d8f16c24475d9f0c6110',
        assetType: 'ImageBitmap',
        dataFormat: 'PNG',
        data: decodePng(WALLPAPER_STAGE_PNG)
    }, {
        id: '89fce40248b6c65c4ecec1cc47bfc3ea',
        assetType: 'ImageBitmap',
        dataFormat: 'PNG',
        data: decodePng(XIAOFANG_PNG)
    }];
};

export default defaultProject;



