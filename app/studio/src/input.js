/**
 * Stage-owned pointer and keyboard input. Coordinates are Scratch-style:
 * (0,0) at the centre, +x right, +y up.
 */
class Input {
    constructor (canvas) {
        this.canvas = canvas;
        this.pointer = {x: 0, y: 0, down: false, inside: false};
        this.keys = new Set();
        this.justPressed = new Set();
        this.justDown = false;
        this._onPointerMove = event => {
            const rect = canvas.getBoundingClientRect();
            const scaleX = 480 / rect.width;
            const scaleY = 360 / rect.height;
            this.pointer.x = (event.clientX - rect.left) * scaleX - 240;
            this.pointer.y = 180 - (event.clientY - rect.top) * scaleY;
            this.pointer.inside = true;
        };
        this._onPointerDown = event => {
            this._onPointerMove(event);
            if (!this.pointer.down) this.justDown = true;
            this.pointer.down = true;
        };
        this._onPointerUp = () => {
            this.pointer.down = false;
        };
        this._onPointerLeave = () => {
            this.pointer.inside = false;
        };
        this._onKeyDown = event => {
            if (!this.keys.has(event.code)) this.justPressed.add(event.code);
            this.keys.add(event.code);
        };
        this._onKeyUp = event => {
            this.keys.delete(event.code);
        };
        this._onBlur = () => {
            this.keys.clear();
            this.justPressed.clear();
            this.pointer.down = false;
        };
        canvas.addEventListener('pointermove', this._onPointerMove);
        canvas.addEventListener('pointerdown', this._onPointerDown);
        canvas.addEventListener('pointerup', this._onPointerUp);
        canvas.addEventListener('pointerleave', this._onPointerLeave);
        window.addEventListener('keydown', this._onKeyDown);
        window.addEventListener('keyup', this._onKeyUp);
        window.addEventListener('blur', this._onBlur);
    }

    keyName (code) {
        if (code === 'Space') return 'space';
        if (code === 'ArrowUp') return 'up';
        if (code === 'ArrowDown') return 'down';
        if (code === 'ArrowLeft') return 'left';
        if (code === 'ArrowRight') return 'right';
        if (/^Key[A-Z]$/u.test(code)) return code.slice(3).toLowerCase();
        return '';
    }

    endFrame () {
        this.justPressed.clear();
        this.justDown = false;
    }

    dispose () {
        const canvas = this.canvas;
        canvas.removeEventListener('pointermove', this._onPointerMove);
        canvas.removeEventListener('pointerdown', this._onPointerDown);
        canvas.removeEventListener('pointerup', this._onPointerUp);
        canvas.removeEventListener('pointerleave', this._onPointerLeave);
        window.removeEventListener('keydown', this._onKeyDown);
        window.removeEventListener('keyup', this._onKeyUp);
        window.removeEventListener('blur', this._onBlur);
    }
}

export {Input};
