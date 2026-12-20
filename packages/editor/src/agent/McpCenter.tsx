import React, {useCallback, useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {
    LuCheck, LuCopy, LuLoaderCircle, LuPlay, LuPlug, LuRefreshCw, LuRotateCw,
    LuSquare, LuTerminal, LuTriangleAlert, LuUsers
} from 'react-icons/lu';
import {clientBridge, type HostMcpServer, type HostMcpServerStatus} from '@/client/mode';
import {AnchorPop, popRect, type PopRect} from '@/ui/AnchorPop';
import {getLocalMcpState, isLocalMcpLive, pairLocalMcp, rememberedLocalMcpCode, useLocalMcp} from './localMcp';
import {activitySnapshot, onActivity, type ActivityEntry} from './activity';
import {t} from '@/i18n';
import './mcp-center.css';

const PHASE_TEXT: Record<string, string> = {
    idle: '未连接', connecting: '配对中…', paired: '编辑器已配对', reconnecting: '正在重连…',
    waiting: '等待服务', error: '连接失败', authorization: '等待授权'
};

const ago = (at: number): string => {
    const s = Math.max(0, Math.round((Date.now() - at) / 1000));
    if (s < 5) return '刚刚';
    if (s < 60) return `${s} 秒前`;
    const m = Math.round(s / 60);
    return m < 60 ? `${m} 分钟前` : new Date(at).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
};

const lineOf = (e: ActivityEntry): string => {
    if (e.subject) return `${e.kind === 'write' ? '修改' : e.kind === 'run' ? '运行' : e.kind === 'view' ? '截图' : '查看'} ${e.subject}`;
    return e.kind === 'turn' ? '开始一轮协作' : e.kind === 'write' ? '修改作品' : e.kind === 'run' ? '运行作品' : '查看作品';
};

const CopyButton: React.FC<{text: string; label: string; copied: boolean; onCopy: (text: string, key: string) => void; token: string; quiet?: boolean}> = ({
    text, label, copied, onCopy, token, quiet
}) => (
    <button type="button" className={`mcp-action-btn${quiet ? ' is-quiet' : ''}${copied ? ' is-copied' : ''}`}
        disabled={!text} onClick={() => onCopy(text, token)}>
        {copied ? <LuCheck /> : <LuCopy />}{copied ? t('已复制') : label}
    </button>
);

const McpPopover: React.FC<{
    status: HostMcpServerStatus | null;
    busy: string;
    error: string;
    anchor: PopRect;
    opener: HTMLElement | null;
    onClose: () => void;
    onAction: (action: 'start' | 'stop' | 'restart') => void;
    onRefresh: () => void;
}> = ({status, busy, error, anchor, opener, onClose, onAction, onRefresh}) => {
    const mcp = useLocalMcp();
    const activity = useSyncExternalStore(onActivity, activitySnapshot);
    const [copied, setCopied] = useState('');
    const copy = useCallback((text: string, key: string): void => {
        void navigator.clipboard?.writeText(text).then(() => {
            setCopied(key);
            window.setTimeout(() => setCopied(current => current === key ? '' : current), 1600);
        }, () => undefined);
    }, []);
    const recent = activity.entries.slice(-5).reverse();
    const running = Boolean(status?.running);
    const code = status?.pairingCode ?? '';
    const phase = isLocalMcpLive(mcp) ? 'paired' : mcp.phase;
    const paired = mcp.phase === 'paired';
    const badge = error || status?.error ? '异常' : running ? '运行中' : busy ? '启动中…' : '未启动';

    return (
        <AnchorPop anchor={anchor} align="end" width={460} label={t('MCP 中心')} opener={opener} onClose={onClose} className="mcp-pop">
            <div className="mcp-head">
                <span className="mcp-head-icon"><LuPlug /></span>
                <div className="mcp-head-main">
                    <strong>{t('MCP 中心')}<em>{t('多 Agent 协作')}</em></strong>
                    <span>{t('让外部 Agent 接入 FloatLab，直接改积木、跑作品、截图与撤销')}</span>
                </div>
                <span className={`mcp-badge${running && !error ? ' is-ok' : error || status?.error ? ' is-bad' : ''}`}>
                    <i aria-hidden="true" />{t(badge)}
                </span>
            </div>

            {error || status?.error ? (
                <div className="mcp-alert"><LuTriangleAlert /><span>{error || status?.error}</span></div>
            ) : null}
            {status && !status.nodeAvailable ? (
                <div className="mcp-alert"><LuTriangleAlert /><span>{t('未检测到 Node.js 20+，内置 MCP 适配器需要 Node 运行时。')}</span></div>
            ) : null}

            <div className="mcp-service">
                <div className="mcp-service-main">
                    <span className={`mcp-dot${running ? ' is-on' : ''}`} />
                    <div>
                        <b>{running ? t('内置 MCP 服务运行中') : t('内置 MCP 服务未启动')}</b>
                        <small>
                            {running
                                ? `${status?.owned ? t('桌面端托管') : t('已接入现有共享桥')} · ${status?.endpoint}`
                                : t('启动后会自动生成配对码并等待 Agent 接入')}
                        </small>
                    </div>
                </div>
                <div className="mcp-service-actions">
                    {running ? (
                        <>
                            <button type="button" className="mcp-icon-action" title={t('重启 MCP 服务')} disabled={Boolean(busy)}
                                onClick={() => onAction('restart')}>
                                {busy === 'restart' ? <LuLoaderCircle className="is-spin" /> : <LuRotateCw />}
                            </button>
                            <button type="button" className="mcp-icon-action" title={t('停止 MCP 服务')} disabled={Boolean(busy)}
                                onClick={() => onAction('stop')}>
                                {busy === 'stop' ? <LuLoaderCircle className="is-spin" /> : <LuSquare />}
                            </button>
                        </>
                    ) : (
                        <button type="button" className="mcp-start-btn" disabled={Boolean(busy) || status?.nodeAvailable === false}
                            onClick={() => onAction('start')}>
                            {busy === 'start' ? <LuLoaderCircle className="is-spin" /> : <LuPlay />}{t('启动服务')}
                        </button>
                    )}
                    <button type="button" className="mcp-icon-action" title={t('刷新状态')} onClick={onRefresh}>
                        <LuRefreshCw />
                    </button>
                </div>
            </div>

            <div className="mcp-pair-row">
                <div className="mcp-pair-state">
                    <span>{t('编辑器连接')}</span>
                    <b className={paired ? 'is-ok' : phase === 'error' ? 'is-bad' : ''}>
                        <i />{t(PHASE_TEXT[phase] ?? phase)}
                    </b>
                </div>
                {code && !paired ? (
                    <button type="button" className="mcp-action-btn is-quiet" onClick={() => pairLocalMcp(code)}>
                        <LuPlug />{t('立即配对')}
                    </button>
                ) : null}
                {paired ? (
                    <button type="button" className="mcp-action-btn is-quiet is-copied" onClick={onRefresh}>
                        <LuCheck />{t('已就绪')}
                    </button>
                ) : null}
            </div>

            <div className="mcp-multi">
                <span className="mcp-multi-icon"><LuUsers /></span>
                <div>
                    <b>{t('多 Agent · 多人同时协作')}</b>
                    <p>{t('同一份 Agent 配置可以被多个 Agent 同时启动：后启动的会自动共享本地桥，各自绑定当前作品；写入都会记入活动记录，也可以一键撤销这一轮。')}</p>
                </div>
            </div>

            {status ? (
                <>
                    <div className="mcp-section-title">{t('Agent 接入配置')}</div>
                    <pre className="mcp-config">{status.configJson}</pre>
                    <div className="mcp-actions">
                        <CopyButton text={status.configJson} label={t('复制 Agent 配置')} copied={copied === 'config'} onCopy={copy} token="config" />
                        <CopyButton text={status.launchCommand} label={t('复制启动命令')} copied={copied === 'command'} onCopy={copy} token="command" quiet />
                        <CopyButton text={code} label={t('复制配对码')} copied={copied === 'code'} onCopy={copy} token="code" quiet />
                    </div>
                    <div className="mcp-endpoints">
                        <span><LuTerminal />{t('编辑器桥')}<code>ws://127.0.0.1:{status.wsPort}</code></span>
                        <span><LuPlug />{t('Agent 桥')}<code>http://127.0.0.1:{status.httpPort}</code></span>
                    </div>
                    {code ? (
                        <div className="mcp-code-row">
                            <span>{t('配对码')}</span>
                            <code>{code}</code>
                        </div>
                    ) : null}
                </>
            ) : (
                <div className="mcp-loading"><LuLoaderCircle className="is-spin" />{t('正在读取 MCP 状态…')}</div>
            )}

            <div className="mcp-section-title mcp-section-activity">
                {t('最近 Agent 动态')}
                <span>{t('支持 Claude Desktop / Cursor / Codex 等 MCP 客户端')}</span>
            </div>
            {recent.length ? (
                <ul className="mcp-activity">
                    {recent.map(entry => (
                        <li key={entry.id} className={entry.ok === false ? 'is-failed' : entry.endedAt === null ? 'is-running' : ''}>
                            <i /><span>{t(lineOf(entry))}</span>
                            <time>{ago(entry.startedAt)}</time>
                        </li>
                    ))}
                </ul>
            ) : (
                <div className="mcp-empty">{t('还没有 Agent 动过这个作品。把上面的配置粘进 MCP 客户端，连接后这里会显示实时动态。')}</div>
            )}

            <div className="mcp-foot">
                <span>{t('写入有活动记录 · 支持按轮撤销')}</span>
                {status?.logPath ? <span className="mcp-log" title={status.logPath}>{t('日志')}：{status.logPath.split(/[\\/]/).pop()}</span> : null}
            </div>
        </AnchorPop>
    );
};

const McpCenterInner: React.FC<{api: HostMcpServer}> = ({api}) => {
    const btn = useRef<HTMLButtonElement>(null);
    const [anchor, setAnchor] = useState<PopRect | null>(null);
    const [status, setStatus] = useState<HostMcpServerStatus | null>(null);
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const pairedCode = useRef('');
    const mcp = useLocalMcp();

    const refresh = useCallback(async (): Promise<void> => {
        try {
            const next = await api.status();
            setStatus(next);
            setError('');
            if (next.running && next.pairingCode) {
                const state = getLocalMcpState();
                if (state.phase === 'paired' && rememberedLocalMcpCode() === next.pairingCode) {
                    pairedCode.current = next.pairingCode;
                } else if (pairedCode.current !== next.pairingCode && state.phase !== 'connecting' && state.phase !== 'paired') {
                    // 桌面端内置 MCP 已托管运行时，优先自动切到 MCP 配对；
                    // 即使本机 CLI 授权流程把 phase 占成 authorization，也不应挡住 MCP 自动连接。
                    pairedCode.current = next.pairingCode;
                    pairLocalMcp(next.pairingCode);
                }
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    }, [api]);

    useEffect(() => {
        void refresh();
        const timer = window.setInterval(() => { void refresh(); }, 2600);
        return () => window.clearInterval(timer);
    }, [refresh]);

    useEffect(() => {
        if (mcp.phase === 'paired' && status?.pairingCode) pairedCode.current = status.pairingCode;
    }, [mcp.phase, status?.pairingCode]);

    const action = useCallback((kind: 'start' | 'stop' | 'restart'): void => {
        if (busy) return;
        setBusy(kind);
        setError('');
        const call = kind === 'start' ? api.start() : kind === 'stop' ? api.stop() : api.restart();
        void call.then(next => {
            setStatus(next);
            if (next.pairingCode && next.running && kind !== 'stop') {
                pairedCode.current = '';
                window.setTimeout(() => { void refresh(); }, 350);
            }
        }).catch(err => setError(err instanceof Error ? err.message : String(err)))
            .finally(() => setBusy(''));
    }, [api, busy, refresh]);

    const running = Boolean(status?.running);
    const paired = mcp.phase === 'paired';
    const bad = Boolean(error || status?.error);
    return (
        <div className="mcp-center-wrap">
            <button
                ref={btn}
                type="button"
                className={`app-icon-btn mcp-center-btn${anchor ? ' is-on' : ''}${running && paired ? ' is-ok' : running ? ' is-wait' : ''}${bad ? ' is-bad' : ''}`}
                title={t('MCP 中心（Agent 接入与多 Agent 协作）')}
                aria-label={t('MCP 中心')}
                aria-haspopup="dialog"
                aria-expanded={Boolean(anchor)}
                onClick={() => setAnchor(anchor ? null : btn.current ? popRect(btn.current) : null)}
            >
                <LuPlug />
                <span className="mcp-center-text">MCP</span>
                <i className="mcp-center-dot" aria-hidden="true" />
            </button>
            {anchor ? (
                <McpPopover
                    status={status}
                    busy={busy}
                    error={error}
                    anchor={anchor}
                    opener={btn.current}
                    onClose={() => setAnchor(null)}
                    onAction={action}
                    onRefresh={() => { void refresh(); }}
                />
            ) : null}
        </div>
    );
};

/** 顶栏常驻 MCP 中心：内置 MCP 服务状态、Agent 配置、配对与多 Agent 协作入口。 */
const McpCenter: React.FC = () => {
    const api = clientBridge()?.mcpServer;
    if (!api) return null;
    return <McpCenterInner api={api} />;
};

export default McpCenter;