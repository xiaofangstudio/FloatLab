import './renderer.js';
import {installBlocks, buildToolbox, createTheme} from './blocks.js';
import {StudioStage} from './stage.js';

const STORAGE_KEY = 'floatlab.studio.workspace.v2';
const PROJECT_KEY = 'floatlab.studio.project.v1';

const $ = selector => document.querySelector(selector);

const consoleEl = $('#console');
const blocklyDiv = $('#blocklyDiv');
const canvas = $('#stage-canvas');
const runButton = $('#run-button');
const stopButton = $('#stop-button');
const stageRun = $('#stage-run');
const stageStop = $('#stage-stop');
const stageIdle = $('#stage-idle');
const stageStatus = $('#stage-status');
const stageBadge = $('.stage-badge');
const saveStatus = $('#save-status');
const blockCount = $('#block-count');
const workspaceState = $('#workspace-state');
const projectName = $('#project-name');
const toast = $('#toast');

let running = false;
let runPending = false;
let autoRunTimer = 0;
let saveTimer = 0;
let toastTimer = 0;
let workspace = null;
let stage = null;
let zoom = 1.0;

const now = () => {
    const date = new Date();
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
};

const log = (text, level = 'info') => {
    if (!consoleEl) return;
    const line = document.createElement('div');
    line.className = `console-line is-${level}`;
    line.innerHTML = `<span class="console-time">${now()}</span><span>${String(text)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</span>`;
    consoleEl.appendChild(line);
    consoleEl.scrollTop = consoleEl.scrollHeight;
    while (consoleEl.children.length > 40) consoleEl.removeChild(consoleEl.firstChild);
};

const showToast = text => {
    if (!toast) return;
    toast.textContent = text;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2400);
};

const setRunningUi = value => {
    running = value;
    runButton.classList.toggle('is-hidden', value);
    stopButton.classList.toggle('is-hidden', !value);
    stageRun.classList.toggle('is-hidden', value);
    stageStop.classList.toggle('is-hidden', !value);
    stageIdle.classList.toggle('is-hidden', value);
    stageStatus.textContent = value ? '运行中' : '就绪';
    stageBadge.innerHTML = value ?
        '<span class="live-dot"></span>LIVE · COPPER' :
        '<span class="live-dot"></span>480 × 360';
    workspaceState.textContent = value ? 'COPPER · RUNNING' : 'COPPER · READY';
};

const setSaveState = text => {
    saveStatus.textContent = text;
};

const updateBlockCount = () => {
    if (!workspace) return;
    const count = workspace.getAllBlocks(false).length;
    blockCount.textContent = String(count);
};

const starterXml = () => `<xml xmlns="https://developers.google.com/blockly/xml">
  <block type="fl_event_whenflagclicked" x="410" y="34">
    <next>
      <block type="fl_motion_gotoxy">
        <value name="X"><shadow type="math_number"><field name="NUM">96</field></shadow></value>
        <value name="Y"><shadow type="math_number"><field name="NUM">48</field></shadow></value>
        <next>
          <block type="fl_looks_say">
            <value name="MESSAGE"><shadow type="text"><field name="TEXT">你好，FloatLab</field></shadow></value>
            <next>
              <block type="fl_control_forever">
                <statement name="SUBSTACK">
                  <block type="fl_motion_turnright">
                    <value name="DEGREES"><shadow type="math_number"><field name="NUM">15</field></shadow></value>
                    <next>
                      <block type="fl_looks_nextcostume" />
                    </next>
                  </block>
                </statement>
              </block>
            </next>
          </block>
        </next>
      </block>
    </next>
  </block>
  <block type="fl_func_def" x="670" y="34">
    <field name="NAME">打招呼</field>
    <field name="PARAMS">名字</field>
    <statement name="STACK">
      <block type="fl_looks_say">
        <value name="MESSAGE"><shadow type="text"><field name="TEXT">嗨，我是小方</field></shadow></value>
      </block>
    </statement>
  </block>
</xml>`;

const parseXml = text => {
    try {
        return Blockly.Xml.textToDom(text);
    } catch (error) {
        return Blockly.utils.xml.textToDom(text);
    }
};

const loadStarter = () => {
    const dom = parseXml(starterXml());
    Blockly.Xml.domToWorkspace(dom, workspace);
    workspace.setScale(zoom);
    workspace.scroll(0, 0);
};

const loadSaved = () => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved || /[?&]fresh=1/.test(window.location.search)) {
        loadStarter();
        return;
    }
    try {
        const dom = parseXml(saved);
        Blockly.Xml.domToWorkspace(dom, workspace);
        workspace.setScale(zoom);
        workspace.scroll(0, 0);
    } catch (error) {
        log(`上次的脚本读取失败，已放入示例：${error.message || error}`, 'error');
        loadStarter();
    }
};

const workspaceXml = () => {
    const dom = Blockly.Xml.workspaceToDom(workspace);
    return Blockly.Xml.domToPrettyText(dom);
};

const saveSoon = () => {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
        try {
            window.localStorage.setItem(STORAGE_KEY, workspaceXml());
            window.localStorage.setItem(PROJECT_KEY, projectName.value.trim() || '未命名作品');
            setSaveState('已自动保存');
        } catch (error) {
            setSaveState('保存失败');
        }
    }, 600);
};

const runWorkspace = async () => {
    if (!workspace || !stage) return;
    if (runPending) return;
    runPending = true;
    try {
        const result = await stage.run(workspace);
        if (result && result.source) {
            // Keep the generated Copper behind a debug hook for the desktop
            // console, but never show it in the editing surface.
            window.floatLabCopperSource = result.source;
        }
        if (result && result.ok) {
            setRunningUi(true);
            log('Copper 脚本已加载，舞台开始运行', 'ok');
        } else if (result && result.error) {
            setRunningUi(false);
            log(result.error, 'error');
        }
        return result;
    } catch (error) {
        setRunningUi(false);
        log(error.message || String(error), 'error');
        return {ok: false, error: error.message || String(error)};
    } finally {
        runPending = false;
    }
};

const scheduleAutoRun = () => {
    if (!running) return;
    window.clearTimeout(autoRunTimer);
    autoRunTimer = window.setTimeout(() => {
        if (running) {
            log('积木已更新，重新编译 Copper', 'info');
            runWorkspace();
        }
    }, 700);
};

const stopWorkspace = () => {
    if (stage) stage.stop();
    setRunningUi(false);
    log('运行已停止', 'info');
};

const setupWorkspace = () => {
    installBlocks();
    const toolboxDom = parseXml(buildToolbox());

    workspace = Blockly.inject(blocklyDiv, {
        toolbox: toolboxDom,
        theme: createTheme(),
        renderer: 'floatlab',
        grid: {
            spacing: 24,
            length: 3,
            colour: '#E5EEF4',
            snap: true
        },
        zoom: {
            controls: false,
            wheel: true,
            startScale: zoom,
            maxScale: 1.4,
            minScale: 0.55,
            scaleSpeed: 1.08,
            pinch: true
        },
        move: {
            scrollbars: true,
            drag: true,
            wheel: true
        },
        trashcan: true,
        sounds: false,
        media: './vendor/media/',
        hasCss: true,
        rtl: false
    });

    window.floatLabWorkspace = workspace;
    const renderConstants = workspace.getRenderer && workspace.getRenderer().getConstants();
    if (renderConstants) renderConstants.CORNER_RADIUS = 18;

    const FLYOUT_WIDTH = 360;
    const fitFlyout = () => {
        const flyout = workspace.getFlyout && workspace.getFlyout();
        if (!flyout) return;
        if (flyout.width_ !== FLYOUT_WIDTH) {
            flyout.width_ = FLYOUT_WIDTH;
            workspace.resize();
        }
        if (flyout.scrollToStart) flyout.scrollToStart();
    };
    const openFirstCategory = () => {
        try {
            const toolbox = workspace.getToolbox && workspace.getToolbox();
            const items = toolbox && toolbox.getToolboxItems ? toolbox.getToolboxItems() : [];
            if (toolbox && items.length && toolbox.setSelectedItem) {
                items.forEach(item => {
                    if (!item || item.__floatFit) return;
                    const original = item.onClick;
                    if (typeof original !== 'function') return;
                    item.onClick = function (...args) {
                        const result = original.apply(this, args);
                        window.setTimeout(fitFlyout, 0);
                        return result;
                    };
                    item.__floatFit = true;
                });
                toolbox.setSelectedItem(items[0]);
                fitFlyout();
            }
            if (toolbox && toolbox.getSelectedItem && toolbox.getSelectedItem()) return;
        } catch (error) {
            // The first category is cosmetic; never let it break the workspace.
        }
        if (attempts++ < 12) window.setTimeout(openFirstCategory, 120);
    };
    let attempts = 0;
    window.setTimeout(openFirstCategory, 200);
    window.setTimeout(openFirstCategory, 1000);
    window.setTimeout(openFirstCategory, 1800);

    projectName.value = window.localStorage.getItem(PROJECT_KEY) || projectName.value;
    loadSaved();
    updateBlockCount();
    setSaveState('已自动保存');
    const zoomLabel = $('#zoom-label');
    if (zoomLabel) zoomLabel.textContent = `${Math.round(zoom * 100)}%`;

    workspace.addChangeListener(event => {
        if (event && event.isUiEvent) return;
        updateBlockCount();
        setSaveState('保存中…');
        saveSoon();
        scheduleAutoRun();
    });

    if (workspace.getToolbox && workspace.getToolbox()) {
        const toolboxDiv = document.querySelector('.blocklyToolbox');
        if (toolboxDiv) toolboxDiv.setAttribute('aria-label', '积木分类');
    }
};

const setupChrome = () => {
    runButton.addEventListener('click', runWorkspace);
    stopButton.addEventListener('click', stopWorkspace);
    stageRun.addEventListener('click', runWorkspace);
    stageStop.addEventListener('click', stopWorkspace);

    $('#clear-workspace').addEventListener('click', () => {
        if (!workspace) return;
        if (!window.confirm('清空当前积木画布？')) return;
        Blockly.Events.disable();
        workspace.clear();
        Blockly.Events.enable();
        updateBlockCount();
        window.localStorage.removeItem(STORAGE_KEY);
        log('画布已清空', 'info');
        showToast('画布已清空');
    });

    $('#clear-console').addEventListener('click', () => {
        consoleEl.innerHTML = '';
        log('控制台已清空', 'info');
    });

    $('#reset-view').addEventListener('click', () => {
        if (!workspace) return;
        workspace.setScale(zoom);
        workspace.scrollbar?.set(0, 0);
        $('#zoom-label').textContent = `${Math.round(zoom * 100)}%`;
        showToast('工作区已回到起点');
    });

    $('#zoom-in').addEventListener('click', () => {
        zoom = Math.min(1.4, zoom + 0.1);
        workspace?.setScale(zoom);
        $('#zoom-label').textContent = `${Math.round(zoom * 100)}%`;
    });

    $('#zoom-out').addEventListener('click', () => {
        zoom = Math.max(0.55, zoom - 0.1);
        workspace?.setScale(zoom);
        $('#zoom-label').textContent = `${Math.round(zoom * 100)}%`;
    });

    projectName.addEventListener('input', saveSoon);
};

const setupStage = () => {
    stage = new StudioStage(canvas, {
        onReady: () => {
            log('舞台就绪 · 小方已载入', 'ok');
            setRunningUi(false);
        },
        onStatus: (text, level) => log(text, level || 'info'),
        onPrint: text => log(text, 'run'),
        onRunningChange: value => setRunningUi(value),
        onStats: () => {}
    });
    window.floatLabEngine = {
        run: () => runWorkspace(),
        stop: stopWorkspace,
        get workspace () {
            return workspace;
        },
        get stage () {
            return stage;
        }
    };
};

const boot = () => {
    setupChrome();
    setupWorkspace();
    setupStage();
    log('FloatLab Studio 已打开 · Copper 运行时', 'ok');
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, {once: true});
} else {
    boot();
}
