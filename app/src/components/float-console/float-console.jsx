import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';

import styles from './float-console.css';

const MAX_LINES = 200;
const LEVEL_LABELS = {
    info: '信息',
    warn: '警告',
    error: '错误',
    run: '运行'
};

class FloatConsole extends React.Component {
    constructor (props) {
        super(props);
        this.state = {
            open: true,
            lines: [{
                level: 'info',
                text: 'Copper 运行时已连接。积木输出与编译反馈会显示在这里。'
            }]
        };
        this.logRef = React.createRef();
        this.handleToggle = this.handleToggle.bind(this);
        this.handleClear = this.handleClear.bind(this);
        this.handleRunCopper = this.handleRunCopper.bind(this);
    }

    componentDidMount () {
        // Expose a tiny bridge so runtime code (Copper host, VM, extensions) can log here.
        window.floatLabConsole = {
            log: (text, level = 'info') => this.append(text, level),
            clear: () => this.handleClear(),
            runCopper: () => this.runCopper(true)
        };
        if (this.props.vm) {
            this.bindVm(this.props.vm);
        }
    }

    componentWillUnmount () {
        if (window.floatLabConsole && window.floatLabConsole.clear) {
            delete window.floatLabConsole;
        }
        if (this.vmHandlers && this.props.vm && this.props.vm.off) {
            this.vmHandlers.forEach(([event, handler]) => this.props.vm.off(event, handler));
        }
    }

    bindVm (vm) {
        if (!vm.on) return;
        this.vmHandlers = [];
        const add = (event, handler) => {
            vm.on(event, handler);
            this.vmHandlers.push([event, handler]);
        };
        add('PROJECT_RUN_START', () => {
            this.append('开始运行项目。', 'run');
            this.runCopper(false);
        });
        add('PROJECT_RUN_STOP', () => this.append('项目运行结束。', 'info'));
        add('ERROR', error => {
            const message = error && error.message ? error.message : String(error);
            this.append(message, 'error');
        });
    }

    append (text, level = 'info') {
        const line = {
            level: LEVEL_LABELS[level] ? level : 'info',
            text: String(text)
        };
        this.setState(prevState => ({
            lines: prevState.lines.concat([line]).slice(-MAX_LINES)
        }), () => {
            if (this.logRef.current) {
                this.logRef.current.scrollTop = this.logRef.current.scrollHeight;
            }
        });
    }

    handleRunCopper () {
        this.runCopper(true);
    }

    runCopper (verbose) {
        const workspace = window.floatLabBlockly;
        const engine = window.floatLabEngine;
        if (!engine) {
            if (verbose) this.append('舞台引擎还没有准备好。', 'warn');
            return;
        }
        if (!workspace) {
            if (verbose) this.append('当前工作区还没有积木。', 'warn');
            return;
        }
        engine.run(workspace).then(result => {
            if (!result) return;
            if (verbose) {
                this.append(`Copper 源码：\n${result.source}`, 'info');
            }
            if (result.ok) {
                this.append('Copper VM 已加载，舞台开始运行。', 'run');
            } else {
                this.append(`运行错误：${result.error}`, 'error');
            }
        }).catch(error => {
            this.append(`运行失败：${error.message || error}`, 'error');
        });
    }

    handleToggle () {
        this.setState(prevState => ({open: !prevState.open}));
    }

    handleClear () {
        this.setState({lines: []});
    }

    render () {
        const {open, lines} = this.state;
        return (
            <div className={classNames(styles.console, {[styles.consoleClosed]: !open})}>
                <div className={styles.header}>
                    <div className={styles.headerLeft}>
                        <span className={styles.statusDot} />
                        <span className={styles.title}>Copper 控制台</span>
                        <span className={styles.status}>Rust 内核 · 就绪</span>
                    </div>
                    <div className={styles.headerRight}>
                        <button
                            className={styles.iconButton}
                            title="试跑积木"
                            onClick={this.handleRunCopper}
                        >
                            试跑
                        </button>
                        <button
                            className={styles.iconButton}
                            title="清空"
                            onClick={this.handleClear}
                        >
                            清空
                        </button>
                        <button
                            className={styles.iconButton}
                            title={open ? '收起控制台' : '展开控制台'}
                            onClick={this.handleToggle}
                        >
                            {open ? '收起' : '展开'}
                        </button>
                    </div>
                </div>
                {open ? (
                    <div className={styles.log} ref={this.logRef}>
                        {lines.length === 0 ? (
                            <div className={styles.empty}>暂无输出</div>
                        ) : lines.map((line, index) => (
                            <div
                                className={classNames(styles.line, styles[line.level])}
                                key={`${index}-${line.text}`}
                            >
                                <span className={styles.level}>{LEVEL_LABELS[line.level]}</span>
                                <span className={styles.text}>{line.text}</span>
                            </div>
                        ))}
                    </div>
                ) : null}
            </div>
        );
    }
}

FloatConsole.propTypes = {
    vm: PropTypes.shape({
        on: PropTypes.func,
        off: PropTypes.func
    })
};

FloatConsole.defaultProps = {
    vm: null
};

export default FloatConsole;

