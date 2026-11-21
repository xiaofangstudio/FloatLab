import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {connect} from 'react-redux';

import {setCustomStageSize} from '../../reducers/custom-stage-size';
import styles from './float-pages.css';

const PAGE_COLORS = ['#4C97FF', '#9966FF', '#40BF4A', '#FFAB19', '#D65CD6', '#4CBFE6'];

const STAGE_RATIOS = [
    {id: '4:3', width: 480, height: 360},
    {id: '16:9', width: 480, height: 270},
    {id: '9:16', width: 270, height: 480},
    {id: '1:1', width: 360, height: 360}
];

class FloatPages extends React.Component {
    constructor (props) {
        super(props);
        this.state = {
            pages: [{id: 0, name: '页面 1'}],
            activeId: 0,
            nextId: 1
        };
        this.handleAddPage = this.handleAddPage.bind(this);
        this.handleSelectPage = this.handleSelectPage.bind(this);
        this.handleRenamePage = this.handleRenamePage.bind(this);
        this.handleRemovePage = this.handleRemovePage.bind(this);
        this.handleRatioChange = this.handleRatioChange.bind(this);
    }

    componentDidMount () {
        const ratioParam = new URLSearchParams(window.location.search).get('ratio');
        const preset = STAGE_RATIOS.find(item => item.id === ratioParam);
        if (preset) {
            if (this.props.onChangeStageSize) {
                this.props.onChangeStageSize(preset.width, preset.height);
            }
            if (this.props.vm && this.props.vm.setStageSize) {
                this.props.vm.setStageSize(preset.width, preset.height);
            }
            return;
        }
        const {customStageSize, vm} = this.props;
        if (!customStageSize || !vm || !vm.setStageSize) return;
        if (customStageSize.width !== 480 || customStageSize.height !== 360) {
            vm.setStageSize(customStageSize.width, customStageSize.height);
        }
    }

    handleRatioChange (e) {
        const ratio = STAGE_RATIOS.find(item => item.id === e.target.value);
        if (!ratio) return;
        if (this.props.onChangeStageSize) {
            this.props.onChangeStageSize(ratio.width, ratio.height);
        }
        if (this.props.vm && this.props.vm.setStageSize) {
            this.props.vm.setStageSize(ratio.width, ratio.height);
        }
    }

    getRatioLabel () {
        const {customStageSize} = this.props;
        if (!customStageSize) return '4:3';
        const match = STAGE_RATIOS.find(item => (
            item.width === customStageSize.width && item.height === customStageSize.height
        ));
        return match ? match.id : `${customStageSize.width}:${customStageSize.height}`;
    }

    handleAddPage () {
        const id = this.state.nextId;
        this.setState(prevState => ({
            pages: prevState.pages.concat([{
                id,
                name: `页面 ${prevState.pages.length + 1}`
            }]),
            activeId: id,
            nextId: id + 1
        }));
    }

    handleSelectPage (id) {
        this.setState({activeId: id});
    }

    handleRenamePage (id, name) {
        this.setState(prevState => ({
            pages: prevState.pages.map(page => (
                page.id === id ? {...page, name} : page
            ))
        }));
    }

    handleRemovePage (id) {
        if (this.state.pages.length <= 1) return;
        this.setState(prevState => {
            const pages = prevState.pages.filter(page => page.id !== id);
            return {
                pages,
                activeId: prevState.activeId === id ? pages[0].id : prevState.activeId
            };
        });
    }

    render () {
        return (
            <div className={styles.pageBar}>
                <div className={styles.title}>
                    <span className={styles.titleIcon} aria-hidden="true" />
                    页面
                </div>
                <div className={styles.pageList}>
                    {this.state.pages.map((page, index) => (
                        <div
                            className={classNames(styles.pageChip, {
                                [styles.pageChipActive]: page.id === this.state.activeId
                            })}
                            key={page.id}
                            onClick={() => this.handleSelectPage(page.id)}
                        >
                            <span
                                className={styles.pageDot}
                                style={{backgroundColor: PAGE_COLORS[index % PAGE_COLORS.length]}}
                            />
                            <input
                                className={styles.pageName}
                                value={page.name}
                                onChange={e => this.handleRenamePage(page.id, e.target.value)}
                                onFocus={() => this.handleSelectPage(page.id)}
                            />
                            {this.state.pages.length > 1 ? (
                                <button
                                    className={styles.pageRemove}
                                    title="删除页面"
                                    onClick={e => {
                                        e.stopPropagation();
                                        this.handleRemovePage(page.id);
                                    }}
                                >
                                    ×
                                </button>
                            ) : null}
                        </div>
                    ))}
                    <button
                        className={styles.addPage}
                        title="新建页面"
                        onClick={this.handleAddPage}
                    >
                        +
                    </button>
                </div>
                <div className={styles.ratio}>
                    <span className={styles.ratioLabel}>舞台</span>
                    <select
                        className={styles.ratioSelect}
                        title="舞台比例"
                        value={this.getRatioLabel()}
                        onChange={this.handleRatioChange}
                    >
                        {STAGE_RATIOS.map(ratio => (
                            <option key={ratio.id} value={ratio.id}>
                                {ratio.id}
                            </option>
                        ))}
                        {STAGE_RATIOS.some(r => r.id === this.getRatioLabel()) ? null : (
                            <option value={this.getRatioLabel()}>{this.getRatioLabel()}</option>
                        )}
                    </select>
                </div>
            </div>
        );
    }
}

FloatPages.propTypes = {
    customStageSize: PropTypes.shape({
        width: PropTypes.number,
        height: PropTypes.number
    }),
    onChangeStageSize: PropTypes.func,
    vm: PropTypes.shape({
        on: PropTypes.func,
        setStageSize: PropTypes.func
    })
};

const mapStateToProps = state => ({
    customStageSize: state.scratchGui.customStageSize
});

const mapDispatchToProps = dispatch => ({
    onChangeStageSize: (width, height) => dispatch(setCustomStageSize(width, height))
});

export default connect(mapStateToProps, mapDispatchToProps)(FloatPages);
