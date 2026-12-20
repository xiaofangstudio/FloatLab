//! 内置 MCP（Model Context Protocol）服务管理。
//!
//! 桌面版把打包好的 stdio MCP 适配器写到用户配置目录，并在启动时拉起它：
//!   - 适配器内部起本地桥（WS 17394 + HTTP 17397），编辑器通过 WebSocket 配对；
//!   - 外部 Agent（Claude Desktop / Cursor / Codex 等）用返回的 configJson 启动同一个适配器；
//!   - 多个 Agent 再启动适配器时会自动接入已有共享桥（见 gandi-mcp.mjs），实现多 Agent 同时协作。

use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::AppHandle;

const MCP_SERVER_JS: &str = include_str!("../resources/cli/gandi-mcp.mjs");
const DEFAULT_MCP_HTTP_PORT: u16 = 17397;
const DEFAULT_MCP_WS_PORT: u16 = 17394;

#[derive(Default)]
pub struct McpState {
    child: Mutex<Option<Child>>,
    last_error: Mutex<Option<String>>,
    starting: AtomicBool,
}

struct StartGuard<'a>(&'a AtomicBool);
impl Drop for StartGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpStatus {
    pub running: bool,
    pub owned: bool,
    pub node_available: bool,
    pub multi_agent: bool,
    pub endpoint: String,
    pub http_port: u16,
    pub ws_port: u16,
    pub pairing_code: Option<String>,
    pub script_path: String,
    pub launch_command: String,
    pub config_json: String,
    pub log_path: String,
    pub error: Option<String>,
}

fn pairing_file() -> PathBuf {
    crate::cli::config_dir().join("mcp-pairing.json")
}

fn script_file() -> PathBuf {
    crate::cli::config_dir().join("mcp-server").join("gandi-mcp.mjs")
}

fn log_file() -> PathBuf {
    crate::cli::config_dir().join("mcp-server.log")
}

fn materialize_script() -> Result<PathBuf, String> {
    let dir = script_file().parent().unwrap().to_path_buf();
    fs::create_dir_all(&dir).map_err(|e| format!("创建 MCP 目录失败：{e}"))?;
    let script = script_file();
    let needs_write = match fs::read_to_string(&script) {
        Ok(existing) => existing != MCP_SERVER_JS,
        Err(_) => true,
    };
    if needs_write {
        let tmp = dir.join(format!("gandi-mcp.mjs.{}.tmp", std::process::id()));
        fs::write(&tmp, MCP_SERVER_JS).map_err(|e| format!("写入 MCP 脚本失败：{e}"))?;
        fs::rename(&tmp, &script).map_err(|e| format!("落盘 MCP 脚本失败：{e}"))?;
    }
    let pkg = dir.join("package.json");
    let need_pkg = fs::read_to_string(&pkg).map(|s| !s.contains("\"module\"")).unwrap_or(true);
    if need_pkg {
        let _ = fs::write(pkg, "{\"type\":\"module\"}\n");
    }
    Ok(script)
}

fn node_available() -> bool {
    let Ok(output) = crate::cli::hidden_command("node").arg("-v").output() else {
        return false;
    };
    if !output.status.success() {
        return false;
    }
    let ver = String::from_utf8_lossy(&output.stdout);
    let major = ver
        .trim()
        .trim_start_matches('v')
        .split('.')
        .next()
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(0);
    major >= 20
}

#[derive(Debug, Clone)]
struct PairingInfo {
    code: String,
    http_port: u16,
    ws_port: u16,
}

fn read_pairing() -> Option<PairingInfo> {
    let raw = fs::read_to_string(pairing_file()).ok()?;
    let v: Value = serde_json::from_str(&raw).ok()?;
    let code = v.get("code")?.as_str()?.to_string();
    if code.len() != 48 || !code.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    let http_port = v.get("httpPort").and_then(|x| x.as_u64()).map(|x| x as u16).unwrap_or(DEFAULT_MCP_HTTP_PORT);
    let ws_port = v.get("wsPort").and_then(|x| x.as_u64()).map(|x| x as u16).unwrap_or(DEFAULT_MCP_WS_PORT);
    Some(PairingInfo { code, http_port, ws_port })
}

/// 原始 HTTP 探测：用配对码请求 /status，确认本地桥真的活着。
fn probe_bridge(port: u16, code: &str) -> bool {
    let Ok(addr) = format!("127.0.0.1:{port}").parse::<SocketAddr>() else { return false; };
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(350)) else { return false; };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(600)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(400)));
    let req = format!(
        "GET /status HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {code}\r\nConnection: close\r\n\r\n"
    );
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = Vec::new();
    let _ = stream.take(8192).read_to_end(&mut buf);
    let text = String::from_utf8_lossy(&buf);
    text.contains("200") && text.contains("\"ok\":true")
}

fn child_alive(state: &McpState) -> bool {
    let mut guard = match state.child.lock() {
        Ok(g) => g,
        Err(_) => return false,
    };
    if let Some(child) = guard.as_mut() {
        match child.try_wait() {
            Ok(None) => return true,
            Ok(Some(_)) | Err(_) => {
                *guard = None;
                return false;
            }
        }
    }
    false
}

fn build_status(state: &McpState) -> McpStatus {
    let script = script_file();
    let pairing = read_pairing();
    let owned = child_alive(state);
    let external_alive = pairing.as_ref().map(|p| probe_bridge(p.http_port, &p.code)).unwrap_or(false);
    let running = owned || external_alive;
    let http_port = pairing.as_ref().map(|p| p.http_port).unwrap_or(DEFAULT_MCP_HTTP_PORT);
    let ws_port = pairing.as_ref().map(|p| p.ws_port).unwrap_or(DEFAULT_MCP_WS_PORT);
    let pairing_code = pairing.as_ref().map(|p| p.code.clone());
    let script_path = script.to_string_lossy().to_string();
    let launch_command = format!("node \"{}\"", script_path);
    let config_json = serde_json::to_string_pretty(&serde_json::json!({
        "mcpServers": {
            "floatlab": {
                "command": "node",
                "args": [script_path]
            }
        }
    }))
    .unwrap_or_else(|_| "{}".to_string());
    let error = if running { None } else { state.last_error.lock().ok().and_then(|g| g.clone()) };
    McpStatus {
        running,
        owned,
        node_available: node_available(),
        multi_agent: true,
        endpoint: format!("http://127.0.0.1:{http_port}"),
        http_port,
        ws_port,
        pairing_code,
        script_path,
        launch_command,
        config_json,
        log_path: log_file().to_string_lossy().to_string(),
        error,
    }
}

#[tauri::command]
pub fn mcp_status(state: tauri::State<'_, McpState>) -> McpStatus {
    build_status(&state)
}

#[tauri::command]
pub fn mcp_start(app: AppHandle, state: tauri::State<'_, McpState>) -> McpStatus {
    let _ = app;
    start_inner(&state);
    build_status(&state)
}

#[tauri::command]
pub fn mcp_stop(state: tauri::State<'_, McpState>) -> McpStatus {
    stop_inner(&state);
    build_status(&state)
}

#[tauri::command]
pub fn mcp_restart(app: AppHandle, state: tauri::State<'_, McpState>) -> McpStatus {
    let _ = app;
    stop_inner(&state);
    start_inner(&state);
    build_status(&state)
}

fn stop_inner(state: &McpState) {
    if let Ok(mut guard) = state.child.lock() {
        if let Some(mut child) = guard.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
    if let Ok(mut err) = state.last_error.lock() {
        *err = None;
    }
}

pub fn start_inner(state: &McpState) {
    if state.starting.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).is_err() {
        return;
    }
    let _guard = StartGuard(&state.starting);
    if let Ok(mut err) = state.last_error.lock() {
        *err = None;
    }
    if child_alive(state) {
        return;
    }
    // 已有外部 / 上一个进程留下的健康桥：直接复用，不重复拉起。
    if let Some(p) = read_pairing() {
        if probe_bridge(p.http_port, &p.code) {
            return;
        }
    }
    if !node_available() {
        if let Ok(mut err) = state.last_error.lock() {
            *err = Some("未检测到 Node.js 20+，无法启动内置 MCP 适配器".to_string());
        }
        return;
    }
    let script = match materialize_script() {
        Ok(s) => s,
        Err(e) => {
            if let Ok(mut err) = state.last_error.lock() {
                *err = Some(e);
            }
            return;
        }
    };
    // 清掉遗留的孤立锁文件（对应 pid 已不存在）
    let lock = pairing_file().with_extension("json.lock");
    if let Ok(raw) = fs::read_to_string(&lock) {
        let alive = serde_json::from_str::<Value>(&raw)
            .ok()
            .and_then(|v| v.get("pid")?.as_u64())
            .map(|pid| {
                #[cfg(windows)]
                {
                    let out = crate::cli::hidden_command("tasklist")
                        .args(["/FI", &format!("PID eq {pid}"), "/NH"])
                        .output();
                    out.map(|o| String::from_utf8_lossy(&o.stdout).contains(&format!("{pid}")))
                        .unwrap_or(false)
                }
                #[cfg(not(windows))]
                {
                    std::path::Path::new(&format!("/proc/{pid}")).exists()
                }
            })
            .unwrap_or(false);
        if !alive {
            let _ = fs::remove_file(&lock);
        }
    }
    let log = log_file();
    if let Some(parent) = log.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let stderr = fs::OpenOptions::new().create(true).append(true).open(&log).ok();
    let mut cmd: Command = crate::cli::hidden_command("node");
    cmd.arg(&script)
        .env("GANDI_MCP_HTTP_PORT", DEFAULT_MCP_HTTP_PORT.to_string())
        .env("GANDI_CLI_WS_PORT", DEFAULT_MCP_WS_PORT.to_string())
        .env("GANDI_MCP_PAIRING_FILE", pairing_file())
        .stdin(Stdio::piped())
        .stdout(Stdio::null());
    if let Some(file) = stderr {
        cmd.stderr(Stdio::from(file));
    } else {
        cmd.stderr(Stdio::null());
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            if let Ok(mut err) = state.last_error.lock() {
                *err = Some(format!("启动 MCP 适配器失败：{e}"));
            }
            return;
        }
    };
    // 保留 stdin 打开：stdio 关闭会让适配器退出。
    let deadline = Instant::now() + Duration::from_secs(6);
    loop {
        if let Ok(Some(status)) = child.try_wait() {
            if let Ok(mut err) = state.last_error.lock() {
                *err = Some(format!("MCP 适配器提前退出（{status}），详见 {}", log.display()));
            }
            return;
        }
        if let Some(p) = read_pairing() {
            if probe_bridge(p.http_port, &p.code) {
                if let Ok(mut guard) = state.child.lock() {
                    *guard = Some(child);
                }
                return;
            }
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            if let Ok(mut err) = state.last_error.lock() {
                *err = Some("MCP 适配器启动超时，请检查 Node.js 与日志".to_string());
            }
            return;
        }
        std::thread::sleep(Duration::from_millis(180));
    }
}

pub fn on_exit(state: &McpState) {
    stop_inner(state);
}