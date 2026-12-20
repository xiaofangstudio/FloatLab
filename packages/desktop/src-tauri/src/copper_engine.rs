//! Copper 原生 Rust 内核（float-lang）。
//!
//! 桌面端把 Copper 编译器 / 字节码 VM 直接链进 Tauri 后端：
//!   - `copper_native_info`：内核版本、标准库命名空间与函数数量；
//!   - `copper_native_check`：静态诊断（不运行）；
//!   - `copper_native_run`：原生编译并执行一段 Copper 源码；
//!   - `copper_native_selftest`：内置纯语言 + 标准库自检。
//!
//! 舞台积木的宿主回调仍然需要 WebView 里的角色 / 渲染层，所以积木线程由
//! Copper wasm 运行时推进；纯 Copper 计算、诊断、MCP 的代码执行走这里的原生 VM。

use serde::Serialize;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::time::Instant;

const MAX_SOURCE_BYTES: usize = 256 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopperNamespaceInfo {
    pub name: String,
    pub functions: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopperNativeInfo {
    pub engine: String,
    pub version: String,
    pub namespaces: Vec<CopperNamespaceInfo>,
    pub function_count: usize,
    pub block_runtime: String,
    pub block_runtime_note: String,
    pub native_enabled: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopperNativeDiag {
    pub severity: String,
    pub message: String,
    pub line: u32,
    pub col: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopperNativeRunResult {
    pub ok: bool,
    pub output: String,
    pub reports: Vec<String>,
    pub value: String,
    pub value_type: String,
    pub steps: u64,
    pub elapsed_ms: f64,
    pub error: Option<String>,
    pub error_line: Option<u32>,
    pub error_col: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopperNativeCheckResult {
    pub ok: bool,
    pub diagnostics: Vec<CopperNativeDiag>,
    pub elapsed_ms: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopperSelfTestItem {
    pub name: String,
    pub ok: bool,
    pub expected: String,
    pub got: String,
    pub elapsed_ms: f64,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopperSelfTestResult {
    pub ok: bool,
    pub passed: usize,
    pub total: usize,
    pub elapsed_ms: f64,
    pub items: Vec<CopperSelfTestItem>,
    pub version: String,
}

#[tauri::command]
pub fn copper_native_info() -> CopperNativeInfo {
    let mut namespaces = Vec::new();
    let mut function_count = 0usize;
    for (name, funcs) in float_lang::stdlib::NAMESPACES {
        function_count += funcs.len();
        namespaces.push(CopperNamespaceInfo { name: (*name).to_string(), functions: funcs.len() });
    }
    CopperNativeInfo {
        engine: "float-lang/native-rust".to_string(),
        version: float_lang::VERSION.to_string(),
        namespaces,
        function_count,
        block_runtime: "copper-wasm-thread + rust-native-stdlib".to_string(),
        block_runtime_note: "积木由 Copper 编译器转成 CW 字节码并在线程里执行；纯 Copper 脚本与标准库自检直接走 Rust 原生 VM".to_string(),
        native_enabled: true,
    }
}

#[tauri::command]
pub fn copper_native_run(source: String) -> CopperNativeRunResult {
    let started = Instant::now();
    let fail = |message: String, line: Option<u32>, col: Option<u32>| CopperNativeRunResult {
        ok: false,
        output: String::new(),
        reports: Vec::new(),
        value: String::new(),
        value_type: String::new(),
        steps: 0,
        elapsed_ms: started.elapsed().as_secs_f64() * 1000.0,
        error: Some(message),
        error_line: line,
        error_col: col,
    };
    if source.len() > MAX_SOURCE_BYTES {
        return fail(format!("源码超过 {} KB 上限", MAX_SOURCE_BYTES / 1024), None, None);
    }
    let outcome = catch_unwind(AssertUnwindSafe(|| {
        float_lang::api::run_from("main.cw", &source, None).map(|o| {
            (
                o.output,
                o.reports,
                o.value.to_display(),
                o.value.type_name().to_string(),
                o.steps,
            )
        })
    }));
    match outcome {
        Ok(Ok((output, reports, value, value_type, steps))) => CopperNativeRunResult {
            ok: true,
            output,
            reports,
            value,
            value_type,
            steps,
            elapsed_ms: started.elapsed().as_secs_f64() * 1000.0,
            error: None,
            error_line: None,
            error_col: None,
        },
        Ok(Err(err)) => {
            let line = if err.span.line > 0 { Some(err.span.line) } else { None };
            fail(err.to_string(), line, Some(err.span.col))
        }
        Err(_) => fail("Copper 原生 VM 内部崩溃（已拦截）".to_string(), None, None),
    }
}

#[tauri::command]
pub fn copper_native_check(source: String) -> CopperNativeCheckResult {
    let started = Instant::now();
    if source.len() > MAX_SOURCE_BYTES {
        return CopperNativeCheckResult {
            ok: false,
            diagnostics: vec![CopperNativeDiag {
                severity: "error".to_string(),
                message: format!("源码超过 {} KB 上限", MAX_SOURCE_BYTES / 1024),
                line: 0,
                col: 0,
            }],
            elapsed_ms: started.elapsed().as_secs_f64() * 1000.0,
        };
    }
    let outcome = catch_unwind(AssertUnwindSafe(|| float_lang::api::analyze_source(&source)));
    match outcome {
        Ok(list) => {
            let mut diagnostics: Vec<CopperNativeDiag> = list
                .into_iter()
                .map(|d| CopperNativeDiag {
                    severity: match d.severity {
                        float_lang::sema::Severity::Error => "error",
                        float_lang::sema::Severity::Warning => "warning",
                        float_lang::sema::Severity::Hint => "hint",
                    }
                    .to_string(),
                    message: d.message,
                    line: d.line,
                    col: d.col,
                })
                .collect();
            // 语法或编译错误不会出现在 sema 里，再跑一次编译把第一处错误带出来
            if let Err(err) = float_lang::api::compile_source("main.cw", &source, None) {
                let already = diagnostics
                    .iter()
                    .any(|d| d.severity == "error" && d.line == err.span.line && d.message == err.message);
                if !already {
                    diagnostics.insert(
                        0,
                        CopperNativeDiag {
                            severity: "error".to_string(),
                            message: err.message,
                            line: err.span.line,
                            col: err.span.col,
                        },
                    );
                }
            }
            let ok = !diagnostics.iter().any(|d| d.severity == "error");
            CopperNativeCheckResult {
                ok,
                diagnostics,
                elapsed_ms: started.elapsed().as_secs_f64() * 1000.0,
            }
        }
        Err(_) => CopperNativeCheckResult {
            ok: false,
            diagnostics: vec![CopperNativeDiag {
                severity: "error".to_string(),
                message: "Copper 静态检查内部错误（已拦截）".to_string(),
                line: 0,
                col: 0,
            }],
            elapsed_ms: started.elapsed().as_secs_f64() * 1000.0,
        },
    }
}

#[tauri::command]
pub fn copper_native_selftest() -> CopperSelfTestResult {
    let started = Instant::now();
    let cases: [(&str, &str, &str); 6] = [
        ("算术与输出", "print 2 + 3 * 4\n", "14"),
        (
            "循环与累加",
            "int s = 0\nint i = 1\nwhile i <= 10\n    s += i\n    i += 1\nprint s\n",
            "55",
        ),
        (
            "函数与递归",
            "function fact(n)\n    if n <= 1\n        return 1\n    return n * fact(n - 1)\nprint fact(6)\n",
            "720",
        ),
        (
            "列表与字典",
            "list xs = [1, 2, 3]\ndict d = {\"a\": 4}\nprint len(xs) + d[\"a\"]\n",
            "7",
        ),
        (
            "条件与逻辑",
            "int x = 9\nif x > 5 && x < 10\n    print \"ok\"\nelse\n    print \"bad\"\n",
            "ok",
        ),
        (
            "内置标准库",
            "print math.clamp(12, 0, 10)\n",
            "10",
        ),
    ];
    let mut items = Vec::with_capacity(cases.len());
    for (name, source, expected) in cases {
        let t0 = Instant::now();
        let res = catch_unwind(AssertUnwindSafe(|| float_lang::api::run_from("selftest.cw", source, None)));
        let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
        match res {
            Ok(Ok(outcome)) => {
                let got = outcome.output.trim().to_string();
                items.push(CopperSelfTestItem {
                    name: name.to_string(),
                    ok: got == expected,
                    expected: expected.to_string(),
                    got,
                    elapsed_ms,
                    error: None,
                });
            }
            Ok(Err(err)) => items.push(CopperSelfTestItem {
                name: name.to_string(),
                ok: false,
                expected: expected.to_string(),
                got: String::new(),
                elapsed_ms,
                error: Some(err.to_string()),
            }),
            Err(_) => items.push(CopperSelfTestItem {
                name: name.to_string(),
                ok: false,
                expected: expected.to_string(),
                got: String::new(),
                elapsed_ms,
                error: Some("原生 VM 内部崩溃（已拦截）".to_string()),
            }),
        }
    }
    let passed = items.iter().filter(|i| i.ok).count();
    CopperSelfTestResult {
        ok: passed == items.len(),
        passed,
        total: items.len(),
        elapsed_ms: started.elapsed().as_secs_f64() * 1000.0,
        items,
        version: float_lang::VERSION.to_string(),
    }
}