import React from 'react';
import PropTypes from 'prop-types';

import Box from '../box/box.jsx';
import styles from './float-header.css';

const FloatHeader = props => {
    const {vm, onSettings, onAbout} = props;
    const inputRef = React.useRef(null);
    const [status, setStatus] = React.useState('');

    const flash = message => {
        setStatus(message);
        window.setTimeout(() => setStatus(''), 1800);
    };

    const open = () => {
        if (inputRef.current) inputRef.current.click();
    };

    const load = event => {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file || !vm) return;
        const reader = new FileReader();
        reader.onload = () => {
            vm.loadProject(reader.result).then(() => flash('已打开')).catch(() => flash('打开失败'));
        };
        reader.readAsArrayBuffer(file);
    };

    const save = () => {
        if (!vm) return;
        setStatus('保存中…');
        vm.saveProjectSb3().then(content => {
            const url = URL.createObjectURL(content);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'FloatLab作品.floatlab';
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            flash('已保存');
        }).catch(() => flash('保存失败'));
    };

    return (
        <Box className={styles.header}>
            <div className={styles.brand}>
                <div className={styles.mark}>
                    <img
                        alt="小方"
                        draggable={false}
                        src="/blocks-media/floatlab/xiaofang.png"
                    />
                </div>
                <div className={styles.brandText}>
                    <strong>FloatLab</strong>
                    <span>小方工作室 · Copper 语言</span>
                </div>
            </div>

            <div className={styles.project}>
                <span className={styles.pulse} />
                <span className={styles.projectName}>未命名作品</span>
                <span className={styles.projectTag}>本地草稿</span>
                <span className={styles.engineTag}>Copper</span>
            </div>

            <div className={styles.actions}>
                {status ? <span className={styles.status}>{status}</span> : null}
                <button
                    className={styles.ghost}
                    type="button"
                    onClick={open}
                >
                    打开
                </button>
                <button
                    className={styles.ghost}
                    type="button"
                    onClick={() => {
                        if (window.floatLabEngine && window.floatLabBlockly) {
                            window.floatLabEngine.run(window.floatLabBlockly);
                        } else if (vm) {
                            vm.greenFlag();
                        }
                    }}
                >
                    运行
                </button>
                <button
                    className={styles.primary}
                    type="button"
                    onClick={save}
                >
                    保存作品
                </button>
                <button
                    className={styles.iconButton}
                    title="设置"
                    type="button"
                    onClick={onSettings}
                >
                    <span className={styles.gear} />
                </button>
                <button
                    className={styles.iconButton}
                    title="关于 FloatLab"
                    type="button"
                    onClick={onAbout}
                >
                    <span className={styles.info}>i</span>
                </button>
                <input
                    ref={inputRef}
                    accept=".floatlab,.json"
                    className={styles.fileInput}
                    type="file"
                    onChange={load}
                />
            </div>
        </Box>
    );
};

FloatHeader.propTypes = {
    onAbout: PropTypes.func,
    onSettings: PropTypes.func,
    vm: PropTypes.shape({
        greenFlag: PropTypes.func,
        loadProject: PropTypes.func,
        saveProjectSb3: PropTypes.func,
        stopAll: PropTypes.func
    })
};

FloatHeader.defaultProps = {
    onAbout: () => {},
    onSettings: () => {}
};

export default FloatHeader;

