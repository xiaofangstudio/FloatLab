import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
    LuCheck, LuChevronDown, LuCpu, LuLoaderCircle, LuPlay, LuRefreshCw,
    LuSquare, LuTerminal, LuTriangleAlert
} from 'react-icons/lu';
import {clientBridge, type HostCopperNative, type HostCopperNativeInfo, type HostCopperNativeRunResult, type HostCopperSelfTestResult} from '@/client/mode';
import {AnchorPop, popRect, type PopRect} from '@/ui/AnchorPop';
import {engine} from '@/vm/engine';
import {t} from '@/i18n';
import './copper-core.css';

const SAMPLE = `print "Hello, Copper!"
int s = 0
int i = 1
while i <= 10
    s += i
    i += 1
print s
`;

const useCopperThreads = (active: boolean): {copper: number; legacy: number; error: string} => {
    const [snapshot, setSnapshot] = useState({copper: 0, legacy: 0, error: ''});
    useEffect(() => {
        if (!active) return undefined;
        const read = (): void => {
            const runtime = (engine.vm as unknown as {runtime?: any})?.runtime;
            const controller = runtime?.__copperController;
            const legacy = Array.isArray(runtime?.threads)
                ? runtime.threads.filter((th: any) => th && !th.isKilled).length
                : 0;
            setSnapshot({copper: Number(controller?.activeCount ?? 0), legacy, error: String(controller?.lastError ?? '')});
        };
        read();
        const timer = window.setInterval(read, 700);
        return () => window.clearInterval(timer);
    }, [active]);
    return snapshot;
};

const CorePopover: React.FC<{
    api: HostCopperNative;
    anchor: PopRect;
    opener: HTMLElement | null;
    onClose: () => void;
    info: HostCopperNativeInfo | null;
    infoError: string;
    test: HostCopperSelfTestResult | null;
    testBusy: boolean;
    onTest: () => void;
}> = ({api, anchor, opener, onClose, info, infoError, test, testBusy, onTest}) => {
    const [source, setSource] = useState(SAMPLE);
    const [runBusy, setRunBusy] = useState(false);
    const [runResult, setRunResult] = useState<HostCopperNativeRunResult | null>(null);
    const [checkBusy, setCheckBusy] = useState(false);
    const [checkText, setCheckText] = useState('');
    const threads = useCopperThreads(true);

    const run = useCallback(async (): Promise<void> => {
        if (runBusy) return;
        setRunBusy(true);
        setRunResult(null);
        try {
            setRunResult(await api.run(source));
        } catch (err) {
            setRunResult({
                ok: false, output: '', reports: [], value: '', valueType: '', steps: 0, elapsedMs: 0,
                error: err instanceof Error ? err.message : String(err), errorLine: null, errorCol: null
            });
        } finally {
            setRunBusy(false);
        }
    }, [api, runBusy, source]);

    const check = useCallback(async (): Promise<void> => {
        if (checkBusy) return;
        setCheckBusy(true);
        setCheckText('');
        try {
            const res = await api.check(source);
            if (!res.diagnostics.length) {
                setCheckText(t('静态检查通过 · 没有发现问题（{ms} ms）', {ms: res.elapsedMs.toFixed(1)}));
            } else {
                const lines = res.diagnostics.slice(0, 6).map(d =>
                    `${d.severity === 'error' ? '✕' : d.severity === 'warning' ? '!' : '·'} 第 ${d.line} 行：${d.message}`
                );
                setCheckText(`${res.ok ? t('检查完成') : t('发现错误')} · ${res.elapsedMs.toFixed(1)} ms\n${lines.join('\n')}`);
            }
        } catch (err) {
            setCheckText(err instanceof Error ? err.message : String(err));
        } finally {
            setCheckBusy(false);
        }
    }, [api, checkBusy, source]);

    const show = runResult?.ok
        ? (runResult.output.trim() || runResult.value || t('（没有输出）'))
        : '';

    return (
        <AnchorPop anchor={anchor} align="end" width={438} label={t('Copper 内核')} opener={opener} onClose={onClose} className="core-pop">
            <div className="core-head">
                <span className="core-head-icon"><LuCpu /></span>
                <div className="core-head-main">
                    <strong>{t('Copper 内核中心')}</strong>
                    <span>{info ? `${info.engine} · v${info.version}` : t('正在连接 Rust 后端…')}</span>
                </div>
                <span className={`core-badge${test?.ok ? ' is-ok' : test && !test.ok ? ' is-bad' : ''}`}>
                    <i aria-hidden="true" />
                    {test?.ok ? t('原生 Rust · 就绪') : test && !test.ok ? t('自检失败') : t('检测中')}
                </span>
            </div>

            {infoError ? (
                <div className="core-alert"><LuTriangleAlert /> {infoError}</div>
            ) : null}

            <div className="core-stats">
                <div><span>{t('原生 VM')}</span><b>Rust · float-lang</b></div>
                <div><span>{t('标准库')}</span><b>{info ? `${info.namespaces.length} 库 / ${info.functionCount} 函数` : '—'}</b></div>
                <div><span>{t('积木调度')}</span><b>{t('Copper 接管')}</b></div>
                <div><span>{t('旧 JS 执行线程')}</span><b className={threads.legacy === 0 ? 'is-good' : 'is-warn'}>{threads.legacy}</b></div>
            </div>
            <div className="core-live">
                <span><i className={threads.copper > 0 ? 'is-live' : ''} />{t('当前 Copper 线程：{n}', {n: threads.copper})}</span>
                <span>{t('舞台回调由 WebView 承载，编译 / 诊断 / 标准库与纯脚本走 Rust 原生 VM')}</span>
            </div>
            {threads.error ? <div className="core-alert is-soft"><LuTriangleAlert /> {threads.error}</div> : null}

            <div className="core-section-head">
                <span>{t('原生内核自检')}</span>
                <button type="button" className="core-mini-btn" disabled={testBusy} onClick={onTest}>
                    {testBusy ? <LuLoaderCircle className="is-spin" /> : <LuRefreshCw />}
                    {t('重新自检')}
                </button>
            </div>
            {test ? (
                <div className="core-tests">
                    <div className={`core-test-summary${test.ok ? ' is-ok' : ' is-bad'}`}>
                        {test.ok ? <LuCheck /> : <LuTriangleAlert />}
                        <span>{test.ok ? t('全部通过') : t('有项目失败')} · {test.passed}/{test.total} · {test.elapsedMs.toFixed(1)} ms</span>
                    </div>
                    <div className="core-test-grid">
                        {test.items.map((item, i) => (
                            <div key={i} className={`core-test-item${item.ok ? '' : ' is-bad'}`} title={item.error || `${t('期望')} ${item.expected} · ${t('得到')} ${item.got}`}>
                                {item.ok ? <LuCheck /> : <LuTriangleAlert />}
                                <span>{item.name}</span>
                                <code>{item.ok ? item.got : (item.error || item.got || '—')}</code>
                            </div>
                        ))}
                    </div>
                </div>
            ) : <div className="core-loading"><LuLoaderCircle className="is-spin" /> {t('正在运行内置自检…')}</div>}

            <div className="core-section-head">
                <span><LuTerminal /> {t('Copper 原生试跑')}</span>
                <span className="core-hint">{t('直接交给 Rust 字节码 VM 执行')}</span>
            </div>
            <textarea
                className="core-editor"
                spellCheck={false}
                value={source}
                aria-label={t('Copper 源码')}
                onChange={e => setSource(e.target.value)}
                onKeyDown={e => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        void run();
                    }
                }}
            />
            <div className="core-actions">
                <button type="button" className="core-run-btn" disabled={runBusy} onClick={() => void run()}>
                    {runBusy ? <LuLoaderCircle className="is-spin" /> : <LuPlay />} {t('原生运行')}
                    <kbd>Ctrl ↵</kbd>
                </button>
                <button type="button" className="core-mini-btn" disabled={checkBusy} onClick={() => void check()}>
                    {checkBusy ? <LuLoaderCircle className="is-spin" /> : <LuSquare />} {t('静态检查')}
                </button>
            </div>
            {checkText ? <pre className="core-check">{checkText}</pre> : null}
            {runResult ? (
                <div className={`core-output${runResult.ok ? '' : ' is-error'}`}>
                    <div className="core-output-head">
                        <span>{runResult.ok ? t('运行成功') : t('运行出错')}</span>
                        <span>
                            {runResult.elapsedMs.toFixed(2)} ms · {t('{n} 步', {n: runResult.steps})}
                            {runResult.ok && runResult.valueType ? ` · ${runResult.valueType}` : ''}
                        </span>
                    </div>
                    {runResult.ok ? (
                        <pre>{show}</pre>
                    ) : (
                        <pre>{runResult.error}{runResult.errorLine ? `\n${t('第 {line} 行', {line: runResult.errorLine})}` : ''}</pre>
                    )}
                </div>
            ) : null}

            {info ? (
                <details className="core-libs">
                    <summary><LuChevronDown /> {t('Rust 标准库覆盖：{n} 个命名空间', {n: info.namespaces.length})}</summary>
                    <div className="core-lib-tags">
                        {info.namespaces.map(ns => (
                            <span key={ns.name}><code>{ns.name}</code>{ns.functions}</span>
                        ))}
                    </div>
                </details>
            ) : null}
        </AnchorPop>
    );
};

const CopperCoreInner: React.FC<{api: HostCopperNative}> = ({api}) => {
    const btn = useRef<HTMLButtonElement>(null);
    const [anchor, setAnchor] = useState<PopRect | null>(null);
    const [info, setInfo] = useState<HostCopperNativeInfo | null>(null);
    const [infoError, setInfoError] = useState('');
    const [test, setTest] = useState<HostCopperSelfTestResult | null>(null);
    const [testBusy, setTestBusy] = useState(false);

    const runTest = useCallback((): void => {
        setTestBusy(true);
        void api.selfTest()
            .then(res => setTest(res))
            .catch(err => setInfoError(err instanceof Error ? err.message : String(err)))
            .finally(() => setTestBusy(false));
    }, [api]);

    useEffect(() => {
        let alive = true;
        void api.info()
            .then(i => { if (alive) setInfo(i); })
            .catch(err => { if (alive) setInfoError(err instanceof Error ? err.message : String(err)); });
        runTest();
        return () => { alive = false; };
    }, [api, runTest]);

    const healthy = Boolean(test?.ok && info?.nativeEnabled);
    return (
        <div className="core-chip-wrap">
            <button
                ref={btn}
                type="button"
                className={`app-icon-btn core-chip${anchor ? ' is-on' : ''}${healthy ? ' is-ok' : test && !test.ok ? ' is-bad' : ''}`}
                title={t('Copper 内核中心（Rust 原生）')}
                aria-label={t('Copper 内核')}
                aria-haspopup="dialog"
                aria-expanded={Boolean(anchor)}
                onClick={() => setAnchor(anchor ? null : btn.current ? popRect(btn.current) : null)}
            >
                <LuCpu />
                <span className="core-chip-text">Copper</span>
                <i className="core-chip-dot" aria-hidden="true" />
            </button>
            {anchor ? (
                <CorePopover
                    api={api}
                    anchor={anchor}
                    opener={btn.current}
                    onClose={() => setAnchor(null)}
                    info={info}
                    infoError={infoError}
                    test={test}
                    testBusy={testBusy}
                    onTest={runTest}
                />
            ) : null}
        </div>
    );
};

/** 顶栏 Copper 内核状态 + 原生 Rust 试跑面板。只在提供原生内核的桌面宿主里出现。 */
const CopperCoreStatus: React.FC = () => {
    const api = clientBridge()?.copperNative;
    if (!api) return null;
    return <CopperCoreInner api={api} />;
};

export default CopperCoreStatus;