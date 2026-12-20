#!/usr/bin/env node
/** Thin stdio MCP adapter. A standalone bridge uses the same transport and tool contract as the CLI. */
import {randomBytes} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Server} from '@modelcontextprotocol/sdk/server/index.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {CallToolRequestSchema, ListToolsRequestSchema} from '@modelcontextprotocol/sdk/types.js';
import {createBridge} from '../../cli/lib/bridge.mjs';
import {bridgeEndpoint, readPairingCode, bindingForEndpoint} from '../../cli/lib/config.mjs';
import {toolDescriptors, validateToolArgs, requiresBinding, timeoutFor} from '../../cli/lib/tool-contract.mjs';

const failure = (code, message) => Object.assign(new Error(message), {code});
const testing = process.env.GANDI_MCP_TEST_PORT === '0';
const startupArgs = process.argv.slice(2);
if (startupArgs.some(arg => arg !== '--new-code') || new Set(startupArgs).size !== startupArgs.length)
    throw failure('E_ARGS', 'Only one optional --new-code is supported');
const endpoint = bridgeEndpoint();
const codeFile = process.env.GANDI_MCP_PAIRING_FILE || path.join(
    process.env.APPDATA || (process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') :
        process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')), 'gandi3', 'mcp-pairing.json');
const probeSharedBridge = async (code, httpPort, timeoutMs = 1200) => {
    if (!/^[a-f0-9]{48}$/.test(code ?? '') || !Number.isInteger(httpPort) || httpPort <= 0) return null;
    const base = `http://127.0.0.1:${httpPort}`;
    try {
        const response = await fetch(`${base}/status`, {headers: {Authorization: `Bearer ${code}`},
            signal: AbortSignal.timeout(timeoutMs)});
        if (response.ok && (await response.json()).ok) return {code, endpoint: base};
    } catch { /* bridge not running */ }
    return null;
};
let cliCode = null;
let sharedBridge = null;
if (!testing) {
    const code = readPairingCode();
    if (code) {
        try {
            const response = await fetch(`${endpoint}/status`, {headers: {Authorization: `Bearer ${code}`}, signal: AbortSignal.timeout(1200)});
            if (response.ok && (await response.json()).ok) cliCode = code;
        } catch { /* No CLI bridge: standalone transport is retained. */ }
    }
    // 多 Agent：已有内置 / 独立 MCP 桥在跑时直接接入共享桥，而不是抢锁失败。
    if (!cliCode) {
        try {
            const saved = JSON.parse(fs.readFileSync(codeFile, 'utf8'));
            sharedBridge = await probeSharedBridge(saved?.code, saved?.httpPort);
        } catch { /* first start */ }
    }
    if (!cliCode && !sharedBridge && process.env.GANDI_CLI_ENDPOINT)
        throw failure('E_NO_BRIDGE', 'Configured CLI bridge is unavailable or credentials do not match; start gandi connect');
}
let bridge = null;
let boundSession = null;
const controllers = new Set();
let releaseStandaloneLock = () => {};
if (cliCode) {
    if (startupArgs.includes('--new-code')) throw failure('E_ARGS', 'Stop the CLI bridge and use gandi connect --new-code to rotate credentials');
    boundSession = bindingForEndpoint()?.session ?? null;
    console.error('[Gandi MCP] Using the running gandi connect bridge; pair editor there. Use bind_project before nonreadonly tools.');
} else if (sharedBridge) {
    if (startupArgs.includes('--new-code')) throw failure('E_ARGS', 'Stop the running MCP bridge before rotating credentials');
    console.error(`[Gandi MCP] Multi-Agent: attached to shared local MCP bridge on ${sharedBridge.endpoint}; each Agent binds independently.`);
} else {
    if (!testing || process.env.GANDI_MCP_PAIRING_FILE) {
        fs.mkdirSync(path.dirname(codeFile), {recursive: true, mode: 0o700});
        const lock = `${codeFile}.lock`;
        let descriptor;
        try { descriptor = fs.openSync(lock, 'wx', 0o600); }
        catch (value) {
            if (value.code === 'EEXIST') {
                // 另一个 Agent 正在启动同一个桥：等它把配对信息写好后接入。
                for (let attempt = 0; attempt < 12 && !sharedBridge; attempt += 1) {
                    await new Promise(resolve => setTimeout(resolve, 350));
                    try {
                        const saved = JSON.parse(fs.readFileSync(codeFile, 'utf8'));
                        sharedBridge = await probeSharedBridge(saved?.code, saved?.httpPort, 800);
                    } catch { /* still starting */ }
                }
                if (!sharedBridge)
                    throw failure('E_BUSY', 'Another standalone MCP owns the pairing file, or a stale pairing-file lock remains');
            } else throw value;
        }
        if (!sharedBridge) {
            fs.writeFileSync(descriptor, JSON.stringify({pid: process.pid}));
            let released = false;
            releaseStandaloneLock = () => {
                if (!released) { released = true; fs.closeSync(descriptor); fs.unlinkSync(lock); }
            };
            process.once('exit', releaseStandaloneLock);
        }
    }
    if (!sharedBridge) {
        let code = null;
        if (!startupArgs.includes('--new-code') && (!testing || process.env.GANDI_MCP_PAIRING_FILE)) {
            try { const saved = JSON.parse(fs.readFileSync(codeFile, 'utf8')); if (/^[a-f0-9]{48}$/.test(saved?.code)) code = saved.code; }
            catch { /* first start */ }
        }
        code ??= randomBytes(24).toString('hex');
        const port = Number(process.env.GANDI_MCP_TEST_PORT ?? process.env.GANDI_CLI_WS_PORT ?? 17394);
        let httpPort = Number(process.env.GANDI_MCP_HTTP_PORT ?? 17397);
        const makeBridge = hp => createBridge({code, wsPort: port, httpPort: hp, allowLegacyGeneration: testing,
            log: text => console.error(text.replace('[Gandi bridge]', '[Gandi MCP]'))});
        bridge = makeBridge(httpPort);
        try {
            await bridge.ready;
        } catch (value) {
            await bridge.close().catch(() => {});
            bridge = null;
            if (httpPort !== 0) {
                bridge = makeBridge(0);
                try { await bridge.ready; httpPort = bridge.http.address().port; }
                catch (second) { await bridge?.close().catch(() => {}); bridge = null; throw second; }
            } else throw value;
        }
        if (bridge && (!testing || process.env.GANDI_MCP_PAIRING_FILE)) {
            fs.mkdirSync(path.dirname(codeFile), {recursive: true, mode: 0o700});
            const temporary = `${codeFile}.${process.pid}.tmp`;
            const actualHttpPort = bridge.http.address().port;
            fs.writeFileSync(temporary, JSON.stringify({code, created: new Date().toISOString(), wsPort: port, httpPort: actualHttpPort}),
                {mode: 0o600, flag: 'wx'});
            try { fs.renameSync(temporary, codeFile); }
            finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
        }
        if (bridge) console.error(`[Gandi MCP] Port: ${bridge.wss.address().port}; http: ${bridge.http.address().port}; in FloatLab open the MCP center; pairing code: ${code}`);
    }
}
const getStatus = async signal => {
    if (bridge) return bridge.status();
    const base = sharedBridge?.endpoint ?? endpoint;
    const token = sharedBridge?.code ?? cliCode;
    const response = await fetch(`${base}/status`, {headers: {Authorization: `Bearer ${token}`},
        signal: AbortSignal.any([signal, AbortSignal.timeout(3000)])});
    const value = await response.json();
    if (!value.ok) throw value.error;
    return value.result;
};
const call = async (method, args, signal, sessionOverride) => {
    validateToolArgs(method, args);
    const session = sessionOverride ?? (requiresBinding(method, args) ? boundSession : undefined);
    if (bridge) return bridge.call(method, args, session ?? undefined, {signal});
    if (requiresBinding(method, args) && !session) throw failure('E_PROJECT_CHANGED', 'Inspect the current project and call bind_project before nonreadonly tools');
    const base = sharedBridge?.endpoint ?? endpoint;
    const token = sharedBridge?.code ?? cliCode;
    try {
        const response = await fetch(`${base}/call`, {method: 'POST',
            headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
            body: JSON.stringify({method, args, session: session ?? undefined}),
            signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutFor(method) + 120000 + 5000)])});
        const value = await response.json();
        if (!value.ok) throw value.error;
        return value.result;
    } catch (value) {
        if (value?.code) throw value;
        throw failure(signal.aborted ? 'E_CANCELLED' : 'E_DISCONNECTED', value?.message ?? 'CLI bridge disconnected');
    }
};
const bindDescriptor = {
    name: 'bind_project', description: 'Explicitly pin this MCP adapter to the currently paired project session after inspection. Required before every nonreadonly tool; project/tab changes invalidate it. Does NOT automatically rebind on writes.',
    inputSchema: {type: 'object', properties: {}, additionalProperties: false},
    annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false}
};
const server = new Server({name: 'gandi3-local', version: '0.1.0'}, {capabilities: {tools: {}}});
server.setRequestHandler(ListToolsRequestSchema, () => ({tools: [bindDescriptor, ...toolDescriptors.map(descriptor => ({
    name: descriptor.name, description: `${descriptor.description}\nEffects: ${descriptor.effects.join(', ')}. Binding: ${descriptor.binding}. Approval: ${descriptor.approval.join(', ') || 'none'}. Revision: ${descriptor.revision ?? 'none'}.`,
    inputSchema: descriptor.inputSchema,
    annotations: {readOnlyHint: descriptor.binding === 'none', destructiveHint: descriptor.effects.includes('project-replace'),
        openWorldHint: descriptor.approval.length > 0}
}))]}));
server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const controller = new AbortController();
    controllers.add(controller);
    const signal = AbortSignal.any([controller.signal, extra.signal]);
    try {
        const name = request.params.name;
        const args = request.params.arguments ?? {};
        let result;
        if (name === 'bind_project') {
            if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length)
                throw failure('E_ARGS', 'bind_project takes no arguments');
            const status = await getStatus(signal);
            if (!status.paired || !status.session) throw failure('E_NO_EDITOR', 'Human must pair the editor before binding');
            if (status.loading) throw failure('E_PROJECT_LOADING', 'Wait for project loading to finish before binding');
            const overview = await call('get_overview', {}, signal, status.session);
            boundSession = status.session;
            result = {bound: true, session: status.session, generation: status.generation, overview};
        } else result = await call(name, args, signal);
        if (name === 'view') {
            const match = /^data:(image\/\w+);base64,(.+)$/.exec(result?.image ?? '');
            if (!match) throw failure('E_IMAGE', 'No image returned');
            return {content: [{type: 'image', mimeType: match[1], data: match[2]},
                {type: 'text', text: JSON.stringify({width: result.width, height: result.height, ...result.describes})}]};
        }
        return {content: [{type: 'text', text: JSON.stringify(result)}]};
    } catch (value) {
        return {isError: true, content: [{type: 'text', text: JSON.stringify({code: value?.code ?? 'E_INTERNAL',
            message: value?.message ?? String(value), path: value?.path, details: value?.details})}]};
    } finally { controllers.delete(controller); }
});
const shutdown = async () => {
    for (const controller of controllers) controller.abort();
    await bridge?.close();
    releaseStandaloneLock();
    await server.close();
};
await server.connect(new StdioServerTransport());
process.stdin.once('end', () => { void shutdown(); });
process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });
// Stdio shutdown must cancel browser waits as well as removing pending responses.
