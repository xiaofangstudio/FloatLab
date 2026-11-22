import PropTypes from 'prop-types';
import React from 'react';

import {FloatEngine} from '../../engine/engine.js';
import styles from './float-stage.css';

class FloatStage extends React.Component {
    constructor (props) {
        super(props);
        this.canvasRef = React.createRef();
        this.engine = null;
        this.state = {running: false};
        this.handleTargetsUpdate = this.handleTargetsUpdate.bind(this);
        this.run = this.run.bind(this);
        this.stop = this.stop.bind(this);
    }

    componentDidMount () {
        this.engine = new FloatEngine(this.canvasRef.current, {
            onStatus: (text, level) => {
                if (window.floatLabConsole) window.floatLabConsole.log(text, level || 'info');
            },
            onSource: () => {},
            onPrint: text => {
                if (window.floatLabConsole) window.floatLabConsole.log(text, 'run');
            },
            // Stats are polled by the engine for its own diagnostics. Do not
            // push a React update every half second just to keep them in state.
            onStats: () => {},
            onRunningChange: running => {
                this.setState({running});
            }
        });
        window.floatLabEngine = {
            run: this.run,
            stop: this.stop,
            engine: this.engine
        };
        if (this.props.vm) {
            this.props.vm.on('targetsUpdate', this.handleTargetsUpdate);
        }
        this.loadTarget();
    }

    componentDidUpdate (prevProps) {
        if (prevProps.vm !== this.props.vm) {
            if (prevProps.vm) prevProps.vm.off('targetsUpdate', this.handleTargetsUpdate);
            if (this.props.vm) this.props.vm.on('targetsUpdate', this.handleTargetsUpdate);
            this.loadTarget();
        }
    }

    componentWillUnmount () {
        if (this.props.vm) this.props.vm.off('targetsUpdate', this.handleTargetsUpdate);
        const engine = this.engine;
        if (engine) engine.dispose();
        if (window.floatLabEngine && window.floatLabEngine.engine === engine) delete window.floatLabEngine;
        this.engine = null;
    }

    handleTargetsUpdate () {
        const targetId = this.props.vm && this.props.vm.editingTarget ? this.props.vm.editingTarget.id : null;
        if (targetId && targetId === this.targetId) return;
        this.targetId = targetId;
        this.loadTarget();
    }

    loadTarget () {
        if (!this.engine || !this.props.vm) return;
        const target = this.props.vm.editingTarget;
        this.targetId = target ? target.id : null;
        const stageTarget = this.props.vm.runtime && this.props.vm.runtime.getTargetForStage
            ? this.props.vm.runtime.getTargetForStage()
            : null;
        this.engine.setTarget(target, stageTarget).catch(error => {
            if (window.floatLabConsole) window.floatLabConsole.log(`舞台加载失败：${error.message || error}`, 'error');
        });
    }

    run (workspace) {
        if (!this.engine) return null;
        return this.engine.run(workspace);
    }

    stop () {
        if (this.engine) this.engine.stop();
    }

    render () {
        return (
            <div className={styles.stage}>
                <canvas
                    ref={this.canvasRef}
                    className={styles.canvas}
                />
                {!this.state || !this.state.running ? (
                    <div className={styles.idle}>
                        <span className={styles.idleDot} />
                        <span>Copper 舞台待机</span>
                    </div>
                ) : null}
            </div>
        );
    }
}

FloatStage.propTypes = {
    vm: PropTypes.shape({
        editingTarget: PropTypes.object,
        on: PropTypes.func,
        off: PropTypes.func,
        runtime: PropTypes.object
    })
};

FloatStage.defaultProps = {
    vm: null
};

export default FloatStage;
