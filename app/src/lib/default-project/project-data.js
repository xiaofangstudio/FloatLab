import {defineMessages} from 'react-intl';
import sharedMessages from '../shared-messages';

let messages = defineMessages({
    variable: {
        defaultMessage: 'my variable',
        description: 'Name for the default variable',
        id: 'gui.defaultProject.variable'
    }
});

messages = {...messages, ...sharedMessages};

// use the default message if a translation function is not passed
const defaultTranslator = msgObj => msgObj.defaultMessage;

/**
 * Generate a localized version of the default project
 * @param {function} translateFunction a function to use for translating the default names
 * @return {object} the project data json for the default project
 */
const projectData = translateFunction => {
    const translator = translateFunction || defaultTranslator;
    return ({
        targets: [
            {
                isStage: true,
                name: 'Stage',
                variables: {
                    '`jEk@4|i[#Fk?(8x)AV.-my variable': [
                        translator(messages.variable),
                        0
                    ]
                },
                lists: {},
                broadcasts: {},
                blocks: {},
                currentCostume: 0,
                costumes: [
                    {
                        assetId: '9289ce31a5b7d8f16c24475d9f0c6110',
                        name: '玻璃晨雾',
                        bitmapResolution: 1,
                        md5ext: '9289ce31a5b7d8f16c24475d9f0c6110.png',
                        dataFormat: 'png',
                        rotationCenterX: 240,
                        rotationCenterY: 180
                    }
                ],
                sounds: [],
                volume: 100
            },
            {
                isStage: false,
                name: '小方',
                variables: {},
                lists: {},
                broadcasts: {},
                blocks: {
                    'floatlab-start': {
                        opcode: 'event_whenflagclicked',
                        next: null,
                        parent: null,
                        inputs: {},
                        fields: {},
                        shadow: false,
                        topLevel: true,
                        x: 48,
                        y: 48
                    }
                },
                comments: {},
                currentCostume: 0,
                costumes: [
                    {
                        assetId: '89fce40248b6c65c4ecec1cc47bfc3ea',
                        name: '小方',
                        bitmapResolution: 1,
                        md5ext: '89fce40248b6c65c4ecec1cc47bfc3ea.png',
                        dataFormat: 'png',
                        rotationCenterX: 256,
                        rotationCenterY: 256
                    }
                ],
                sounds: [],
                volume: 100,
                visible: true,
                x: 0,
                y: 0,
                size: 100,
                direction: 90,
                draggable: false,
                rotationStyle: 'all around'
            }
        ],
        meta: {
            semver: '3.0.0',
            vm: '0.1.0',
            agent: ''
        }
    });
};


export default projectData;


