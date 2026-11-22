/**
 * FloatLab engine v0.
 *
 * The editor owns the stage; the block workspace is compiled to Copper and
 * executed by the persistent wasm VM. This class only moves data between the
 * VM globals, the 2D world and the Canvas2D renderer.
 */
import {CopperVM} from './copper-vm.js';
import {Input} from './input.js';
import {Renderer2D} from './renderer2d.js';
import {compileWorkspace} from '../lib/float-block-compiler.js';

const STAGE_WIDTH = 480;
const STAGE_HEIGHT = 360;

const numberOr = (value, fallback) => (Number.isFinite(value) ? value : fallback);

class FloatEngine {
    constructor (canvas, callbacks = {}) {
        this.canvas = canvas;
        this.callbacks = callbacks;
        this.renderer = new Renderer2D(canvas);
        this.input = new Input(canvas);
        this.vm = new CopperVM();
        this.world = {
            width: STAGE_WIDTH,
            height: STAGE_HEIGHT,
            time: 0,
            entities: [],
            backdropColor: '#eaf5ff'
        };
        this.entity = {
            id: 'sprite',
            x: 0,
            y: 0,
            direction: 90,
            size: 100,
            visible: true,
            layer: 0,
            image: null,
            imageTrim: null,
            imageScale: 1,
            costumes: [],
            sayText: '',
            sayKind: 0,
            color: '#57c8ff',
            effect_ghost: 0
        };
        this.world.entities = [this.entity];
        this.target = null;
        this.stageTarget = null;
        this.costumes = [];
        this.backdrops = [];
        this.backdropImage = null;
        this.running = false;
        this.scriptLoaded = false;
        this.lastTime = 0;
        this.frameHandle = 0;
        this.frameCount = 0;
        this.fps = 0;
        this.fpsTime = 0;
        this.tickMs = 0;
        this.compiled = null;
        this.onUpdateName = null;
        this.lastCostumeName = '';
        this.lastBackdropName = '';
        this.oneShotDone = false;
        this._loop = this._loop.bind(this);
    }

    async setTarget (target, stageTarget) {
        this.target = target || null;
        this.stageTarget = stageTarget || null;
        this.costumes = await this.loadCostumes(target);
        this.backdrops = await this.loadCostumes(stageTarget || target);
        this.entity.costumes = this.costumes;
        this.setEntityImage(this.costumes[0] || null);
        this.backdropImage = this.backdrops[0] ? this.backdrops[0].image : null;
        this.syncFromTarget();
        this.render();
    }

    async loadCostumes (target) {
        if (!target || !target.getCostumes) return [];
        const costumes = target.getCostumes() || [];
        const result = [];
        for (let index = 0; index < costumes.length; index++) {
            const costume = costumes[index];
            let image = null;
            let trim = null;
            try {
                if (costume.asset && costume.asset.encodeDataURI) {
                    image = await this.loadImage(costume.asset.encodeDataURI());
                    trim = this.trimImage(image);
                }
            } catch (error) {
                image = null;
                trim = null;
            }
            result.push({name: costume.name || `造型${index + 1}`, image, trim, index});
        }
        return result;
    }

    trimImage (image) {
        if (!image || !image.width || !image.height) return null;
        try {
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(image, 0, 0);
            const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
            let minX = image.width;
            let minY = image.height;
            let maxX = -1;
            let maxY = -1;
            for (let y = 0; y < image.height; y++) {
                for (let x = 0; x < image.width; x++) {
                    if (pixels[(y * image.width + x) * 4 + 3] > 8) {
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
            }
            if (maxX < minX || maxY < minY) return null;
            return {x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1};
        } catch (error) {
            return null;
        }
    }

    loadImage (src) {
        return new Promise(resolve => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => resolve(null);
            image.src = src;
        });
    }

    syncFromTarget () {
        const target = this.target;
        if (!target) return;
        this.entity.x = numberOr(target.x, 0);
        this.entity.y = numberOr(target.y, 0);
        this.entity.direction = numberOr(target.direction, 90);
        this.entity.size = numberOr(target.size, 100);
        this.entity.visible = target.visible !== false;
        const costumeIndex = numberOr(target.currentCostume, 0);
        this.setEntityImage(this.pickCostume(costumeIndex, ''));
        this.entity.sayText = '';
    }

    setEntityImage (costume) {
        this.entity.image = costume ? costume.image : null;
        this.entity.imageTrim = costume ? costume.trim : null;
        this.entity.imageScale = 1;
    }

    pickCostume (index, name) {
        if (name) {
            const named = this.costumes.find(costume => costume.name === name);
            if (named) return named;
        }
        if (!this.costumes.length) return null;
        const safeIndex = ((Math.floor(index) % this.costumes.length) + this.costumes.length) % this.costumes.length;
        return this.costumes[safeIndex];
    }

    pickBackdrop (index, name) {
        if (name) {
            const named = this.backdrops.find(costume => costume.name === name);
            if (named) return named.image;
        }
        if (!this.backdrops.length) return null;
        const safeIndex = ((Math.floor(index) % this.backdrops.length) + this.backdrops.length) % this.backdrops.length;
        return this.backdrops[safeIndex].image;
    }

    async run (workspace) {
        this.compiled = compileWorkspace(workspace);
        this.scriptLoaded = false;
        this.oneShotDone = false;
        this.onUpdateName = this.compiled.functions.update;
        if (this.running) this.stop();
        this.vm.dispose();
        try {
            await this.vm.load(this.compiled.source);
            this.scriptLoaded = true;
            if (this.target) {
                this.vm.setNumber('costume_index', numberOr(this.target.currentCostume, 0));
                this.vm.setNumber('backdrop_index', numberOr(this.stageTarget && this.stageTarget.currentCostume, 0));
                this.vm.setString('costume_name', '');
                this.vm.setString('backdrop_name', '');
                // A reload is a rerun of the same editor target, not a teleport
                // to (0, 0). Seed the VM from the target's current stage state.
                this.vm.setNumber('x', numberOr(this.target.x, this.entity.x));
                this.vm.setNumber('y', numberOr(this.target.y, this.entity.y));
                this.vm.setNumber('direction', numberOr(this.target.direction, this.entity.direction));
                this.vm.setNumber('size', numberOr(this.target.size, this.entity.size));
                this.vm.setNumber('visible', this.target.visible === false ? 0 : 1);
                this.vm.setNumber('layer', numberOr(this.target.layerOrder, this.entity.layer));
            }
            this.callbacks.onSource?.(this.compiled.source);
            this.callbacks.onStatus?.('Copper VM 已加载', 'ok');
            this.start();
            return {ok: true, source: this.compiled.source};
        } catch (error) {
            this.callbacks.onStatus?.(error.message || String(error), 'error');
            return {ok: false, error: error.message || String(error)};
        }
    }

    start () {
        if (!this.scriptLoaded) {
            this.callbacks.onStatus?.('没有可运行的 Copper 脚本', 'warn');
            return;
        }
        if (this.running) this.stop();
        this.running = true;
        this.oneShotDone = false;
        this.world.time = 0;
        this.entity.sayText = '';
        this.lastCostumeName = '';
        this.lastBackdropName = '';
        this.lastTime = performance.now();
        this.frameHandle = requestAnimationFrame(this._loop);
        this.callbacks.onRunningChange?.(true);
        try {
            if (this.vm.hasFunction('on_start')) this.call('on_start');
            this.oneShotDone = true;
        } catch (error) {
            this.fail(error);
        }
    }

    call (name) {
        const output = this.vm.call(name);
        if (output && output !== 'null') this.callbacks.onPrint?.(output);
        return output;
    }

    stop () {
        if (!this.running) return;
        this.running = false;
        cancelAnimationFrame(this.frameHandle);
        this.callbacks.onRunningChange?.(false);
    }

    fail (error) {
        this.scriptLoaded = false;
        this.stop();
        const message = error && error.message ? error.message : String(error);
        this.callbacks.onStatus?.(message, 'error');
    }

    _loop (now) {
        if (!this.running) return;
        const dt = Math.min(0.05, (now - this.lastTime) / 1000);
        this.lastTime = now;
        const start = performance.now();
        try {
            this.tick(dt);
        } catch (error) {
            this.fail(error);
            return;
        }
        this.tickMs = performance.now() - start;
        this.render();
        this.input.endFrame();
        this.frameCount += 1;
        this.fpsTime += dt;
        if (this.fpsTime >= 0.5) {
            this.fps = Math.round(this.frameCount / this.fpsTime);
            this.callbacks.onStats?.({
                fps: this.fps,
                entities: this.world.entities.length,
                tickMs: this.tickMs,
                scriptLoaded: this.scriptLoaded
            });
            this.frameCount = 0;
            this.fpsTime = 0;
        }
        this.frameHandle = requestAnimationFrame(this._loop);
    }

    tick (dt) {
        this.world.time += dt;
        this.setGlobals(dt);
        if (this.onUpdateName && this.vm.hasFunction(this.onUpdateName)) {
            this.call(this.onUpdateName);
        } else if (!this.oneShotDone && this.vm.hasFunction('on_start')) {
            this.call('on_start');
            this.oneShotDone = true;
        }
        if (this.input.justPressed.size && this.vm.hasFunction('on_key')) {
            this.call('on_key');
        }
        if (this.input.justDown && this.vm.hasFunction('on_click')) {
            this.call('on_click');
        }
        const broadcast = this.vm.getString('broadcast_msg', '');
        if (broadcast && this.vm.hasFunction('on_broadcast')) {
            this.vm.setString('broadcast_msg', '');
            this.call('on_broadcast');
        }
        this.readGlobals();
    }

    setGlobals (dt) {
        if (!this.vm.loaded) return;
        this.vm.setNumber('dt', dt);
        this.vm.setNumber('engine_time', this.world.time);
        this.vm.setNumber('mouse_x', this.input.pointer.x);
        this.vm.setNumber('mouse_y', this.input.pointer.y);
        this.vm.setNumber('mouse_down', this.input.pointer.down ? 1 : 0);
        const distance = Math.hypot(this.input.pointer.x - this.entity.x, this.input.pointer.y - this.entity.y);
        this.vm.setNumber('mouse_distance', distance);
        this.vm.setNumber('mouse_touching', this.input.pointer.inside &&
            Math.abs(this.input.pointer.x - this.entity.x) < 36 &&
            Math.abs(this.input.pointer.y - this.entity.y) < 36 ? 1 : 0);
        this.vm.setNumber('key_any', this.input.keys.size ? 1 : 0);
        for (const code of ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
            ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(c => `Key${c}`)]) {
            const name = this.input.keyName(code);
            if (name) this.vm.setNumber(`key_${name}`, this.input.keys.has(code) ? 1 : 0);
        }
    }

    readGlobals () {
        if (!this.vm.loaded) return;
        const entity = this.entity;
        const x = this.vm.getNumber('x');
        const y = this.vm.getNumber('y');
        const direction = this.vm.getNumber('direction');
        const size = this.vm.getNumber('size');
        const visible = this.vm.getNumber('visible');
        const layer = this.vm.getNumber('layer');
        if (Number.isFinite(x)) entity.x = x;
        if (Number.isFinite(y)) entity.y = y;
        if (Number.isFinite(direction)) entity.direction = direction;
        if (Number.isFinite(size)) entity.size = Math.max(1, Math.min(500, size));
        if (Number.isFinite(visible)) entity.visible = visible > 0;
        if (Number.isFinite(layer)) entity.layer = layer;

        const costumeIndex = this.vm.getNumber('costume_index');
        const costumeName = this.vm.getString('costume_name', '');
        if (costumeName) {
            this.setEntityImage(this.pickCostume(0, costumeName));
        } else if (Number.isFinite(costumeIndex)) {
            this.setEntityImage(this.pickCostume(costumeIndex, ''));
        }

        const backdropIndex = this.vm.getNumber('backdrop_index');
        const backdropName = this.vm.getString('backdrop_name', '');
        if (backdropName) {
            this.backdropImage = this.pickBackdrop(0, backdropName);
        } else if (Number.isFinite(backdropIndex)) {
            this.backdropImage = this.pickBackdrop(backdropIndex, '');
        }

        const sayText = this.vm.getString('say_text', '');
        const sayKind = this.vm.getNumber('say_kind');
        const sayUntil = this.vm.getNumber('say_until');
        if (sayText) {
            entity.sayText = sayText;
            entity.sayKind = Number.isFinite(sayKind) ? sayKind : 0;
            if (Number.isFinite(sayUntil) && sayUntil > 0 && this.world.time >= sayUntil) {
                entity.sayText = '';
                this.vm.setString('say_text', '');
            }
        } else {
            entity.sayText = '';
        }

        if (this.target) {
            this.target.x = entity.x;
            this.target.y = entity.y;
            this.target.direction = entity.direction;
            this.target.size = entity.size;
            this.target.visible = entity.visible;
        }
    }

    render () {
        this.renderer.render(this.world, this.backdropImage, this.entity.id);
    }

    dispose () {
        this.stop();
        this.vm.dispose();
        this.input.dispose();
    }
}

export {FloatEngine};
