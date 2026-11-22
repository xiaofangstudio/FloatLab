/**
 * FloatLab 2D stage renderer.
 *
 * Canvas2D, not scratch-render: one 480x360 logical stage, real costume images
 * from the project, rotation, size, speech bubbles and a lightweight selection
 * outline. The simulation is owned by FloatEngine.
 */
class Renderer2D {
    constructor (canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.width = 480;
        this.height = 360;
        this.canvas.width = this.width;
        this.canvas.height = this.height;
    }

    clear (backdropImage, backdropColor = '#eaf5ff') {
        const ctx = this.ctx;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, this.width, this.height);
        ctx.fillStyle = backdropColor;
        ctx.fillRect(0, 0, this.width, this.height);
        if (backdropImage) {
            const scale = Math.max(this.width / backdropImage.width, this.height / backdropImage.height);
            const w = backdropImage.width * scale;
            const h = backdropImage.height * scale;
            ctx.drawImage(backdropImage, (this.width - w) / 2, (this.height - h) / 2, w, h);
        }
    }

    drawEntity (entity, selected) {
        if (!entity.visible) return;
        const ctx = this.ctx;
        const px = this.width / 2 + entity.x;
        const py = this.height / 2 - entity.y;
        const trim = entity.imageTrim;
        const contentWidth = trim ? trim.w : (entity.image ? entity.image.width : 64);
        const contentHeight = trim ? trim.h : (entity.image ? entity.image.height : 64);
        const baseScale = 96 / Math.max(contentWidth, contentHeight);
        const scale = Math.max(0.01, baseScale * entity.size / 100);
        const rotation = (90 - entity.direction) * Math.PI / 180;

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rotation);
        ctx.scale(scale, scale);

        if (entity.effect_ghost) ctx.globalAlpha = Math.max(0, 1 - entity.effect_ghost / 100);
        if (entity.image && trim) {
            ctx.drawImage(
                entity.image,
                trim.x, trim.y, trim.w, trim.h,
                -trim.w / 2, -trim.h / 2, trim.w, trim.h
            );
        } else if (entity.image) {
            const w = entity.image.width;
            const h = entity.image.height;
            ctx.drawImage(entity.image, -w / 2, -h / 2, w, h);
        } else {
            this.drawFallbackSprite(entity);
        }
        ctx.restore();

        if (selected) {
            ctx.save();
            ctx.strokeStyle = 'rgba(63, 134, 255, 0.9)';
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 4]);
            ctx.strokeRect(px - 36, py - 36, 72, 72);
            ctx.restore();
        }

        if (entity.sayText) {
            this.drawBubble(px, py, entity.sayText, entity.sayKind);
        }
    }

    drawFallbackSprite (entity) {
        const ctx = this.ctx;
        const size = 64;
        ctx.fillStyle = entity.color || '#57c8ff';
        ctx.beginPath();
        ctx.roundRect(-size / 2, -size / 2, size, size, 12);
        ctx.fill();
        ctx.fillStyle = '#0b1520';
        ctx.beginPath();
        ctx.roundRect(-20, -9, 9, 18, 6);
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(11, -9, 9, 18, 6);
        ctx.fill();
    }

    drawBubble (x, y, text, kind) {
        const ctx = this.ctx;
        ctx.save();
        ctx.font = '600 13px "Segoe UI", "Microsoft YaHei", sans-serif';
        const lines = String(text).split('\n').slice(0, 4);
        const width = Math.min(260, Math.max(60, Math.max(...lines.map(line => ctx.measureText(line).width)) + 24));
        const height = 24 + lines.length * 18;
        const left = Math.max(6, Math.min(this.width - width - 6, x - width / 2));
        const top = Math.max(6, y - 58 - height);
        ctx.fillStyle = kind ? 'rgba(255, 255, 255, 0.96)' : 'rgba(255, 255, 255, 0.96)';
        ctx.strokeStyle = 'rgba(63, 134, 255, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(left, top, width, height, 12);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - 6, top + height);
        ctx.lineTo(x, top + height + 8);
        ctx.lineTo(x + 6, top + height);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#17324d';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        lines.forEach((line, index) => {
            ctx.fillText(line, left + width / 2, top + 20 + index * 18);
        });
        ctx.restore();
    }

    drawGrid () {
        const ctx = this.ctx;
        ctx.save();
        ctx.strokeStyle = 'rgba(83, 124, 160, 0.08)';
        ctx.lineWidth = 1;
        for (let x = 0; x <= this.width; x += 40) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, this.height);
            ctx.stroke();
        }
        for (let y = 0; y <= this.height; y += 40) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(this.width, y);
            ctx.stroke();
        }
        ctx.restore();
    }

    render (world, backdropImage, selectedId) {
        this.clear(backdropImage, world.backdropColor);
        this.drawGrid();
        const entities = world.entities.slice().sort((a, b) => (a.layer || 0) - (b.layer || 0));
        entities.forEach(entity => this.drawEntity(entity, entity.id === selectedId));
    }
}

export {Renderer2D};
