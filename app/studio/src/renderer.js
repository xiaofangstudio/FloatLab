/**
 * FloatLab's own rounded block renderer.
 *
 * Blockly's zelos renderer still draws Scratch-style hats, C-shaped statement
 * mouths and puzzle notches. FloatLab does not want any of those silhouettes.
 * This renderer keeps Blockly's layout/connection model, but paints every
 * block as one soft rounded card. Statement blocks become a rounded group with
 * a header divider instead of a C shape.
 */

const RADIUS = 18;

const roundedCard = (width, height, radius = RADIUS) => {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    return (
        `M ${r},0 H ${width - r} Q ${width},0 ${width},${r} ` +
        `V ${height - r} Q ${width},${height} ${width - r},${height} ` +
        `H ${r} Q 0,${height} 0,${height - r} V ${r} Q 0,0 ${r},0 Z`
    );
};

class FloatLabDrawer extends Blockly.zelos.Drawer {
    drawOutline_() {
        const info = this.info_;
        const width = Math.max(1, info.widthWithChildren);
        const height = Math.max(1, info.height);
        this.outlinePath_ = roundedCard(width, height);

        // Connections are still Blockly connections. They are just invisible
        // soft sockets, so keep their offsets in sync with the rounded card.
        this.positionPreviousConnection_();
        this.positionNextConnection_();
        this.positionOutputConnection_();

        const statementRows = [];
        for (const row of info.rows) {
            if (row.hasStatement) {
                this.positionStatementInputConnection_(row);
                statementRows.push(row);
            } else if (row.hasExternalInput) {
                this.positionExternalValueConnection_(row);
            }
        }

        // A thin divider under the header makes nested blocks read as a group,
        // without drawing a Scratch-style C mouth.
        for (const row of statementRows) {
            this.outlinePath_ += ` M 0,${row.yPos} H ${width}`;
        }

        // Statement bodies get a quiet left rail only. Drawing a second
        // rounded rectangle inside the parent card read as a box inside a box,
        // so the nesting affordance is one rail, not a double border.
        statementRows.forEach((row, index) => {
            const next = statementRows[index + 1];
            const top = row.yPos + 5;
            const bottom = (next ? next.yPos : height) - 7;
            if (bottom - top < 18) return;
            this.outlinePath_ += ` M 9,${top + 2} V ${bottom - 2}`;
        });

        // Keep connection geometry invisible: the rounded cards themselves
        // are the visual language. No Scratch teeth, no tiny socket pills.
        // Blockly still owns the connections; they are only not painted.
    }
}

class FloatLabRenderer extends Blockly.zelos.Renderer {
    makeDrawer_(block, info) {
        return new FloatLabDrawer(block, info);
    }

    makeConstants_() {
        const constants = super.makeConstants_();
        constants.CORNER_RADIUS = RADIUS;
        // Collapse the reserved empty statement area. Nested blocks still
        // determine their own height, but an empty loop/function should not
        // read as a large blank panel.
        constants.EMPTY_STATEMENT_INPUT_HEIGHT = 8;
        constants.BOTTOM_ROW_AFTER_STATEMENT_MIN_HEIGHT = 0;
        constants.STATEMENT_BOTTOM_SPACER = -16;
        constants.TOP_ROW_PRECEDES_STATEMENT_MIN_HEIGHT = 8;
        constants.BETWEEN_STATEMENT_PADDING_Y = 3;
        return constants;
    }
}

Blockly.blockRendering.register('floatlab', FloatLabRenderer);

export {FloatLabRenderer, RADIUS};
