/**
 * 积木栏长积木的紧凑摘要替身（编程猫 / KN 式）。
 *
 * 积木栏窄，长积木（多参数、多分支）直接摆进去要么被裁掉、要么被折成好几行、
 * 一块占半屏。这里在积木栏里只放一个「短名字 + …」的纯文字替身（没有任何输入槽，
 * 高度和普通积木一样），拖出来时由 placeNewBlock_ 换成真正的完整积木。
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

export const PROXY_STMT = 'copper_palette_proxy_stmt';
export const PROXY_OUT = 'copper_palette_proxy_out';

let blocksRegistered = false;
let flyoutPatched = false;

const escAttr = (s: string): string => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export const isProxyType = (type: string): boolean =>
    type === PROXY_STMT || type === PROXY_OUT;

/** 生成一个摘要替身的 XML；realXml 是拖出来之后要还原的完整积木 XML。 */
export const proxyBlockXml = (
    kind: 'stmt' | 'out', label: string, colour: string, realXml: string
): string => {
    const type = kind === 'out' ? PROXY_OUT : PROXY_STMT;
    return `<block type="${type}"><mutation real="${escAttr(realXml)}" colour="${escAttr(colour)}"/>` +
        `<field name="LABEL">${escAttr(label)}</field></block>`;
};

export const registerPaletteProxyBlocks = (Blockly: Any): void => {
    if (blocksRegistered || !Blockly?.Blocks) {
        return;
    }
    blocksRegistered = true;
    const define = (name: string, isOut: boolean): void => {
        Blockly.Blocks[name] = {
            init(this: Any): void {
                const json: Any = {
                    message0: '%1',
                    args0: [{type: 'field_label_serializable', name: 'LABEL', text: '…'}]
                };
                if (isOut) {
                    json.output = null;
                    json.outputShape = 2;
                } else {
                    json.previousStatement = null;
                    json.nextStatement = null;
                    json.extensions = ['shape_statement'];
                }
                this.jsonInit(json);
                if (typeof this.setColour === 'function') {
                    this.setColour('#64748B');
                }
                this.setTooltip('拖动到工作区会展开成完整积木');
            },
            domToMutation(this: Any, xmlElement: Element): void {
                const real = xmlElement.getAttribute('real');
                if (real) {
                    this.__copperRealXml = real;
                }
                const colour = xmlElement.getAttribute('colour');
                if (colour && typeof this.setColour === 'function') {
                    this.setColour(colour);
                }
            },
            mutationToDom(this: Any): Element {
                const mutation = document.createElement('mutation');
                if (this.__copperRealXml) {
                    mutation.setAttribute('real', this.__copperRealXml);
                }
                const colour = this.getColour?.();
                if (colour) {
                    mutation.setAttribute('colour', String(colour));
                }
                return mutation;
            }
        };
    };
    define(PROXY_STMT, false);
    define(PROXY_OUT, true);
};

/**
 * 拦下从积木栏拖出 / 点击复制积木的瞬间：替身换成真正的长积木，位置算法与
 * Blockly.Flyout.prototype.placeNewBlock_ 一致。
 */
export const installPaletteProxy = (Blockly: Any): void => {
    if (flyoutPatched) {
        return;
    }
    const proto = Blockly?.Flyout?.prototype;
    if (!proto?.placeNewBlock_) {
        return;
    }
    flyoutPatched = true;
    const orig = proto.placeNewBlock_;
    proto.placeNewBlock_ = function(oldBlock: Any): Any {
        const real = oldBlock?.__copperRealXml;
        if (!real) {
            return orig.call(this, oldBlock);
        }
        const targetWorkspace = this.targetWorkspace_;
        const svgRootOld = oldBlock.getSvgRoot();
        if (!svgRootOld) {
            throw 'oldBlock is not rendered.';
        }
        const xml = Blockly.Xml.textToDom(`<xml xmlns="http://www.w3.org/1999/xhtml">${real}</xml>`).firstElementChild;
        if (!xml) {
            return orig.call(this, oldBlock);
        }
        targetWorkspace.setResizesEnabled(false);
        const block = Blockly.Xml.domToBlock(xml, targetWorkspace);
        const svgRootNew = block.getSvgRoot();
        if (!svgRootNew) {
            throw 'block is not rendered.';
        }
        const mainOffsetPixels = targetWorkspace.getOriginOffsetInPixels();
        const flyoutOffsetPixels = this.workspace_.getOriginOffsetInPixels();
        const oldPos = oldBlock.getRelativeToSurfaceXY();
        const flyoutScale = this.workspace_.scale || 1;
        const deltaX = flyoutOffsetPixels.x + oldPos.x * flyoutScale - mainOffsetPixels.x;
        const deltaY = flyoutOffsetPixels.y + oldPos.y * flyoutScale - mainOffsetPixels.y;
        const targetScale = targetWorkspace.scale || 1;
        block.moveBy(deltaX / targetScale, deltaY / targetScale);
        return block;
    };
};