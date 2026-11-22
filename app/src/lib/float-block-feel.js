/**
 * FloatLab block feel: bigger rounded corners, more magnetic seams, and a
 * lightweight WebAudio "click" when two blocks snap together.
 *
 * No image assets and no continuous animation loops — this stays cheap.
 */

/**
 * FloatLab's stack blocks are deliberately asymmetric:
 *   - right edge: near-circular corner (the block reads like a soft capsule end)
 *   - left edge: almost flat, only a few pixels of rounding
 *   - top-left: square when a block is connected above
 *   - bottom-left: square when a block is connected below
 *   - terminal blocks (no next connection) keep an oversized bottom-left curve
 *
 * The path is drawn per block, so the seam corners flatten only when the
 * connection is real. The hidden notch is kept at the standard size for the
 * connection solver, but its height is not added to the visible block height;
 * that removes the old 8px air gap between snapped blocks.
 */
const installCornerRadius = ScratchBlocks => {
    const BlockSvg = ScratchBlocks.BlockSvg;
    if (!BlockSvg || !BlockSvg.GRID_UNIT) return;
    if (BlockSvg.__floatAsymmetricCorners) return;

    const GRID_UNIT = BlockSvg.GRID_UNIT;
    // A block is a tool, not a candy pill. Keep the silhouette soft enough to
    // touch, but square enough that a stack reads as one assembled object.
    const RIGHT_RADIUS = 2 * GRID_UNIT;
    const LEFT_RADIUS = 1 * GRID_UNIT;
    BlockSvg.CORNER_RADIUS = RIGHT_RADIUS;
    // The renderer bakes these path constants at module load, so they must be
    // rebuilt too or the visible outline stays at the old right radius.
    BlockSvg.TOP_LEFT_CORNER_START = `m 0,${RIGHT_RADIUS}`;
    BlockSvg.TOP_LEFT_CORNER = `A ${RIGHT_RADIUS},${RIGHT_RADIUS} 0 0,1 ${RIGHT_RADIUS},0`;
    BlockSvg.TOP_RIGHT_CORNER = `a ${RIGHT_RADIUS},${RIGHT_RADIUS} 0 0,1 ${RIGHT_RADIUS},${RIGHT_RADIUS}`;
    BlockSvg.BOTTOM_RIGHT_CORNER = `a ${RIGHT_RADIUS},${RIGHT_RADIUS} 0 0,1 -${RIGHT_RADIUS},${RIGHT_RADIUS}`;
    BlockSvg.BOTTOM_LEFT_CORNER = `a ${RIGHT_RADIUS},${RIGHT_RADIUS} 0 0,1 -${RIGHT_RADIUS},-${RIGHT_RADIUS}`;
    BlockSvg.INNER_TOP_LEFT_CORNER = `a ${RIGHT_RADIUS},${RIGHT_RADIUS} 0 0,0 -${RIGHT_RADIUS},${RIGHT_RADIUS}`;
    BlockSvg.INNER_BOTTOM_LEFT_CORNER = `a ${RIGHT_RADIUS},${RIGHT_RADIUS} 0 0,0 ${RIGHT_RADIUS},${RIGHT_RADIUS}`;
    // Field wells are smaller than the block body: a thin slot, not a second
    // pill sitting on top of the block.
    BlockSvg.NUMBER_FIELD_CORNER_RADIUS = 1.5 * GRID_UNIT;
    BlockSvg.FIELD_DEFAULT_CORNER_RADIUS = 1.5 * GRID_UNIT;
    BlockSvg.TEXT_FIELD_CORNER_RADIUS = 1 * GRID_UNIT;
    BlockSvg.DEFINE_HAT_CORNER_RADIUS = 2 * GRID_UNIT;
    // The visual seam is flat, so the notch contributes no drawable height.
    // The two connections still sit exactly on the flat edge.
    BlockSvg.NOTCH_HEIGHT = 0;
    BlockSvg.NOTCH_PATH_LEFT = 'l 32,0';
    BlockSvg.NOTCH_PATH_RIGHT = 'l -32,0';
    // A real hat rises above the body. The flyout reserves this height too.
    BlockSvg.START_HAT_HEIGHT = 3 * GRID_UNIT;
    BlockSvg.START_HAT_PATH = 'm 0,0 l 10,-12 h 76 l 10,12';

    const originalRenderDrawTop = BlockSvg.prototype.renderDrawTop_;
    BlockSvg.prototype.renderDrawTop_ = function (steps, rightEdge) {
        // Function definition hats keep their own special silhouette.
        if (this.type === 'procedures_definition') {
            return originalRenderDrawTop.call(this, steps, rightEdge);
        }
        // Reporters and booleans already have a shaped left edge.
        if (this.edgeShapeWidth_) {
            steps.push('m 0,0');
            steps.push('m ' + this.edgeShapeWidth_ + ',0');
            this.width = rightEdge;
            return;
        }
        // Start hats get a real cap. The wide cap itself is painted after the
        // path is laid out (once the final width is known), so the body only
        // needs its flat top edge here.
        if (this.__floatStart) {
            steps.push('m 0,0');
            this.width = rightEdge;
            return;
        }
        if (this.startHat_) {
            const cap = BlockSvg.START_HAT_HEIGHT || 3 * GRID_UNIT;
            const shoulder = 10;
            const capRight = Math.max(shoulder + 12, rightEdge - RIGHT_RADIUS);
            steps.push('m 0,0');
            steps.push('l', shoulder, -cap);
            steps.push('H', Math.max(shoulder, capRight - shoulder));
            steps.push('l', shoulder, cap);
            if (this.previousConnection) {
                this.previousConnection.setOffsetInBlock(0, 0);
            }
            this.width = rightEdge;
            return;
        }

        const connectedAbove = this.previousConnection && this.previousConnection.targetBlock();
        const topLeftRadius = connectedAbove ? 0 : LEFT_RADIUS;
        steps.push('m 0,' + topLeftRadius);
        if (topLeftRadius > 0) {
            steps.push(
                'A ' + topLeftRadius + ',' + topLeftRadius +
                ' 0 0,1 ' + topLeftRadius + ',0'
            );
        }
        if (this.previousConnection) {
            // A shallow 4px recess makes the stack joint visible even when the
            // blocks are sitting apart in the catalogue. The solver still uses
            // the standard 32px connection offset on the flat top edge.
            steps.push('H', BlockSvg.NOTCH_START_PADDING);
            steps.push('l 6,4');
            steps.push('h 20');
            steps.push('l 6,-4');
            this.previousConnection.setOffsetInBlock(BlockSvg.NOTCH_WIDTH, 0);
        }
        this.width = rightEdge;
    };

    const originalRenderDrawBottom = BlockSvg.prototype.renderDrawBottom_;
    BlockSvg.prototype.renderDrawBottom_ = function (steps, cursorY) {
        if (this.edgeShape_) {
            this.height = cursorY;
            steps.push('H', this.edgeShapeWidth_);
            return;
        }
        // Keep the notch height as internal bottom padding. The next block starts
        // exactly at this padded edge, so the outline touches while the block
        // keeps its full 48px body instead of collapsing into a 40px stub.
        const bottomY = cursorY + BlockSvg.NOTCH_HEIGHT;
        this.height = bottomY;
        steps.push('v', BlockSvg.NOTCH_HEIGHT);
        steps.push(BlockSvg.BOTTOM_RIGHT_CORNER);

        const connectedBelow = this.nextConnection && this.nextConnection.targetBlock();
        if (this.nextConnection) {
            // A 32px bottom tab interlocks with the 4px top recess of the next
            // block. It lives outside the logical height so the stack stays
            // flush while the joint reads as a real puzzle connection.
            const tabRight = BlockSvg.NOTCH_WIDTH + BlockSvg.NOTCH_START_PADDING;
            const notchStart = tabRight + RIGHT_RADIUS;
            if (this.width > tabRight + 1) {
                steps.push('H', tabRight);
                steps.push('v', 4);
                steps.push('h', -BlockSvg.NOTCH_WIDTH);
                steps.push('v', -4);
            } else {
                steps.push('H', notchStart);
            }
            this.nextConnection.setOffsetInBlock(BlockSvg.NOTCH_WIDTH, bottomY);
        }

        let bottomLeftRadius;
        if (!this.nextConnection) {
            // Terminal blocks: the bottom-left is a huge, deliberate curve.
            bottomLeftRadius = Math.min(bottomY / 2, RIGHT_RADIUS);
        } else if (connectedBelow) {
            bottomLeftRadius = 0;
        } else {
            bottomLeftRadius = LEFT_RADIUS;
        }

        if (bottomLeftRadius > 0) {
            steps.push('H', bottomLeftRadius);
            steps.push(
                'a ' + bottomLeftRadius + ',' + bottomLeftRadius +
                ' 0 0,1 -' + bottomLeftRadius + ',-' + bottomLeftRadius
            );
        } else {
            steps.push('H', 0);
        }
        this.height = bottomY;
        // Keep the original method reachable for debugging / future renderer
        // changes, but never let it add the old notch gap back.
        void originalRenderDrawBottom;
    };
    const originalRenderDraw = BlockSvg.prototype.renderDraw_;
    BlockSvg.prototype.renderDraw_ = function (iconWidth, inputRows) {
        if (this.__floatStart && inputRows) {
            // A start block is a script header, not a tiny badge: keep enough
            // width for the label and the launch glyph to breathe.
            inputRows.rightEdge = Math.max(inputRows.rightEdge, 132);
        }
        originalRenderDraw.call(this, iconWidth, inputRows);
        if (this.__floatStart) this.__floatPaintStartCap();
    };

    BlockSvg.prototype.__floatPaintStartCap = function () {
        if (!this.svgPath_ || !this.svgPath_.parentNode) return;
        const oldCap = this.__floatStartCapPath;
        if (oldCap && oldCap.parentNode) oldCap.parentNode.removeChild(oldCap);
        const oldEdge = this.__floatStartCapEdge;
        if (oldEdge && oldEdge.parentNode) oldEdge.parentNode.removeChild(oldEdge);
        const width = this.width;
        if (!width) return;

        const cap = (BlockSvg.START_HAT_HEIGHT || 3 * GRID_UNIT);
        const shoulder = 10;
        const capRight = Math.max(shoulder + 12, width - RIGHT_RADIUS);
        const plateau = Math.max(shoulder, capRight - shoulder);
        const fillD = (
            `M 0,0 L ${shoulder},-${cap} H ${plateau} L ${capRight},0 ` +
            `L ${capRight},1 L 0,1 Z`
        );
        const edgeD = `M 0,0 L ${shoulder},-${cap} H ${plateau} L ${capRight},0`;

        const fill = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        fill.setAttribute('d', fillD);
        fill.setAttribute('fill', '#2A63C0');
        fill.setAttribute('fill-opacity', '0.97');
        fill.setAttribute('stroke', 'none');
        fill.setAttribute('class', 'float-start-cap');
        fill.setAttribute('pointer-events', 'none');
        this.svgPath_.parentNode.insertBefore(fill, this.svgPath_.nextSibling);
        this.__floatStartCapPath = fill;

        const edge = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        edge.setAttribute('d', edgeD);
        edge.setAttribute('fill', 'none');
        edge.setAttribute('stroke', 'rgba(255, 255, 255, 0.40)');
        edge.setAttribute('stroke-width', '1');
        edge.setAttribute('stroke-linejoin', 'round');
        edge.setAttribute('class', 'float-start-cap-edge');
        edge.setAttribute('pointer-events', 'none');
        this.svgPath_.parentNode.insertBefore(edge, fill.nextSibling);
        this.__floatStartCapEdge = edge;
    };

    BlockSvg.__floatAsymmetricCorners = true;
};

const installGlassFilter = () => {
    if (document.getElementById('float-glass-defs')) return;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('id', 'float-glass-defs');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.position = 'absolute';
    svg.style.pointerEvents = 'none';
    svg.innerHTML = `
        <defs>
            <filter id="float-frost" x="-28%" y="-28%" width="156%" height="166%"
                    color-interpolation-filters="sRGB">
                <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1"
                              seed="8" result="noise"/>
                <feColorMatrix in="noise" type="saturate" values="0" result="mono"/>
                <feComponentTransfer in="mono" result="grain">
                    <feFuncA type="linear" slope="0.08"/>
                </feComponentTransfer>
                <feComposite in="grain" in2="SourceGraphic" operator="in" result="clipped"/>
                <feBlend in="SourceGraphic" in2="clipped" mode="soft-light" result="textured"/>
                <feDropShadow in="textured" dx="0" dy="2" stdDeviation="1.6"
                              flood-color="#31556F" flood-opacity="0.14" result="shadow"/>
                <feMerge>
                    <feMergeNode in="shadow"/>
                    <feMergeNode in="textured"/>
                </feMerge>
            </filter>
        </defs>`;
    document.body.appendChild(svg);
};

let audioContext = null;

const playSnapClick = () => {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!audioContext) audioContext = new Ctx();
        if (audioContext.state === 'suspended') {
            // The drag gesture that caused this event is a valid user gesture.
            audioContext.resume().catch(() => {});
        }
        const now = audioContext.currentTime;
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = 'triangle';
        oscillator.frequency.setValueAtTime(1350, now);
        oscillator.frequency.exponentialRampToValueAtTime(760, now + 0.035);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.055, now + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(now);
        oscillator.stop(now + 0.06);
    } catch (e) {
        // Audio is a nicety; never let it break editing.
    }
};

const flashBlock = block => {
    if (!block || !block.getSvgRoot) return;
    const root = block.getSvgRoot();
    if (!root) return;
    root.classList.remove('float-snap');
    // Force a reflow so the animation can restart immediately.
    void root.getBoundingClientRect();
    root.classList.add('float-snap');
    window.setTimeout(() => root.classList.remove('float-snap'), 220);
};

const installSnapFeedback = (ScratchBlocks, workspace) => {
    if (!workspace || !ScratchBlocks.Events) return;
    workspace.addChangeListener(event => {
        if (event.type !== ScratchBlocks.Events.BLOCK_MOVE) return;
        if (event.isUiEvent) return;
        if (!event.newParentId && !event.newInputName) return;
        playSnapClick();
        flashBlock(workspace.getBlockById(event.blockId));
    });
};

const installFloatBlockFeel = (ScratchBlocks, workspace) => {
    installCornerRadius(ScratchBlocks);
    installGlassFilter();
    if (workspace) installSnapFeedback(ScratchBlocks, workspace);
};

export default installFloatBlockFeel;
export {installCornerRadius};

