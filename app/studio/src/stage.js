import {FloatEngine} from './engine.js';

const SPRITE_URL = new URL('../assets/xiaofang-official.jpg', import.meta.url).href;
const BACKDROP_URL = new URL('../assets/wallpaper-stage.png', import.meta.url).href;

const asset = url => ({
    name: '小方',
    asset: {encodeDataURI: () => url}
});

const makeTarget = () => ({
    id: 'floatlab-sprite',
    x: 0,
    y: 0,
    direction: 90,
    size: 100,
    visible: true,
    currentCostume: 0,
    layerOrder: 0,
    getCostumes: () => [asset(SPRITE_URL)]
});

const makeStageTarget = () => ({
    id: 'floatlab-stage',
    currentCostume: 0,
    getCostumes: () => [asset(BACKDROP_URL)]
});

class StudioStage {
    constructor (canvas, callbacks = {}) {
        this.engine = new FloatEngine(canvas, callbacks);
        this.target = makeTarget();
        this.stageTarget = makeStageTarget();
        this.ready = false;
        this.engine.setTarget(this.target, this.stageTarget).then(() => {
            this.ready = true;
            callbacks.onReady?.();
        }).catch(error => {
            callbacks.onStatus?.(`舞台初始化失败：${error.message || error}`, 'error');
        });
    }

    run (workspace) {
        if (!this.ready) {
            return Promise.resolve({ok: false, error: '舞台还没有准备好'});
        }
        return this.engine.run(workspace);
    }

    stop () {
        this.engine.stop();
    }

    dispose () {
        this.engine.dispose();
    }
}

export {StudioStage};
