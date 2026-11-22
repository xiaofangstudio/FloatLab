/**
 * All "start" hats in FloatLab are blue and live under the 开始 category.
 * The plain green-flag hat gets the 小方 mascot as its field image so the first
 * block of a project reads as a little blue 小方 block, not Scratch's cat.
 */

const START_TYPES = [
    'event_whenflagclicked',
    'event_whenkeypressed',
    'event_whenthisspriteclicked',
    'event_whenstageclicked',
    'event_whenbackdropswitchesto',
    'event_whengreaterthan',
    'event_whenbroadcastreceived',
    'control_start_as_clone'
];

const FLOAT_START_BLUE = '#2F6FD0';
const START_ARROW_ICON = '/blocks-media/floatlab/start-arrow.svg';
const START_SPACER_ICON = '/blocks-media/floatlab/start-spacer.svg';
const ARROW_SIZE = 30;

/**
 * Every start block gets the same white circular play glyph on its right end.
 * It is a visual field only: marked non-serializable so it never leaks into
 * the VM project XML.
 */
const addStartArrow = (ScratchBlocks, block) => {
    if (!block || block.type === 'event_whenflagclicked') return;
    if (!ScratchBlocks.FieldImage || !block.inputList || !block.inputList.length) return;
    if (block.__floatStartArrow) return;
    const firstInput = block.inputList[0];
    if (!firstInput.fieldRow) return;
    const field = new ScratchBlocks.FieldImage(START_ARROW_ICON, ARROW_SIZE, ARROW_SIZE, '开始');
    field.name = 'FLOAT_START_ARROW';
    field.SERIALIZABLE = false;
    field.setSourceBlock(block);
    field.init();
    // Right end, matching the flag block's arrow.
    firstInput.fieldRow.push(field);
    block.__floatStartArrow = true;
};

/**
 * Scratch's hats are a shallow dome with a square top-left. FloatLab starts are
 * a low, flat-topped cap with two chamfered shoulders: recognisable as an entry
 * point, but not a Kitten-style blue capsule. The actual path lives in
 * float-block-feel.js so every start type shares one silhouette.
 */
const installStartGeometry = ScratchBlocks => {
    const BlockSvg = ScratchBlocks.BlockSvg;
    if (!BlockSvg || BlockSvg.__floatStartGeometry) return;
    // Keep the flyout layout in sync with the cap that now rises above the body.
    BlockSvg.START_HAT_HEIGHT = 3 * BlockSvg.GRID_UNIT;
    BlockSvg.START_HAT_PATH = 'm 0,0 l 10,-12 h 76 l 10,12';
    BlockSvg.__floatStartGeometry = true;
};

const applyStartBlockStyle = ScratchBlocks => {
    const Blocks = ScratchBlocks.Blocks;
    if (!Blocks) return;
    installStartGeometry(ScratchBlocks);
    START_TYPES.forEach(type => {
        const definition = Blocks[type];
        if (!definition || !definition.init || definition.__floatStyled) return;
        if (type === 'event_whenflagclicked') {
            // The first block is a wide, low start banner: label on the left,
            // a transparent spacer, then the launch glyph on the right. VM
            // still sees the standard event_whenflagclicked opcode.
            definition.init = function () {
                this.jsonInit({
                    id: 'event_whenflagclicked',
                    message0: '开始 %1 %2',
                    args0: [{
                        type: 'field_image',
                        src: START_SPACER_ICON,
                        width: 48,
                        height: 32,
                        alt: ''
                    }, {
                        type: 'field_image',
                        src: START_ARROW_ICON,
                        width: 30,
                        height: 30,
                        alt: '开始'
                    }],
                    category: ScratchBlocks.Categories && ScratchBlocks.Categories.event,
                    extensions: ['colours_event', 'shape_statement']
                });
                this.__floatStart = true;
                this.startHat_ = true;
                this.setColour(FLOAT_START_BLUE);
            };
            definition.__floatStyled = true;
            return;
        }
        const originalInit = definition.init;
        const wrappedInit = function () {
            originalInit.call(this);
            this.__floatStart = true;
            this.setColour(FLOAT_START_BLUE);
            addStartArrow(ScratchBlocks, this);
        };
        wrappedInit.__floatStyled = true;
        definition.init = wrappedInit;
    });
};

export default applyStartBlockStyle;

