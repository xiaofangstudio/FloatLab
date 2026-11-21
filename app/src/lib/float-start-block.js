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

const FLOAT_START_BLUE = '#3F86FF';
const START_ARROW_ICON = '/blocks-media/floatlab/start-arrow.svg';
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
 * flat, generously rounded squares: the top-left corner is rounded just like the
 * top-right, and no extra hat height is added. The 小方 field above supplies the
 * two eyes.
 */
const installStartGeometry = ScratchBlocks => {
    const BlockSvg = ScratchBlocks.BlockSvg;
    if (!BlockSvg || BlockSvg.__floatStartGeometry) return;
    const originalRenderDrawTop = BlockSvg.prototype.renderDrawTop_;
    const radius = BlockSvg.CORNER_RADIUS;
    BlockSvg.prototype.renderDrawTop_ = function (steps, rightEdge) {
        if (this.startHat_ && this.type !== 'procedures_definition' && this.type !== 'procedures_prototype') {
            // Rounded top-left, then a completely flat top. The right renderer
            // adds the matching rounded top-right corner.
            steps.push(BlockSvg.TOP_LEFT_CORNER_START);
            steps.push(BlockSvg.TOP_LEFT_CORNER);
            steps.push('h', Math.max(0, 96 - radius));
            this.width = rightEdge;
            return;
        }
        return originalRenderDrawTop.call(this, steps, rightEdge);
    };
    // Keep the fallback path flat too, for any renderer path that bypasses the
    // monkey-patched method above.
    BlockSvg.START_HAT_PATH = 'l 96,0';
    BlockSvg.START_HAT_HEIGHT = 0;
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
            // The first block is a normal rounded block with 小方 on it, not Scratch's
            // green-flag hat. VM still sees the standard event_whenflagclicked opcode.
            definition.init = function () {
                this.jsonInit({
                    id: 'event_whenflagclicked',
                    message0: '当开始被点击 %1',
                    args0: [{
                        type: 'field_image',
                        src: START_ARROW_ICON,
                        width: 32,
                        height: 32,
                        alt: '开始'
                    }],
                    category: ScratchBlocks.Categories && ScratchBlocks.Categories.event,
                    extensions: ['colours_event', 'shape_statement']
                });
                this.__floatStart = true;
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

