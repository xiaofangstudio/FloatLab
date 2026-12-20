//! FloatLab 的 Copper 运行时嵌入层。
//!
//! 把 Copper（float-lang）的字节码虚拟机编成一个 wasm 模块，编辑器直接加载：
//!   - 每个脚本线程一台 `Vm`（`copper_new_thread` 编译 + 启动）；
//!   - 每帧由编辑器调 `copper_thread_call` 推进线程，等让出的线程自己从 `__pc` 续跑；
//!   - 脚本里所有 `__h_` 开头的调用走宿主桥（`fl_host_call`），由 JS 侧驱动舞台。
//!
//! 字符串进 wasm 走 (ptr,len)，结果文本放输出缓冲用 `copper_out_ptr/len` 取回。

use std::cell::RefCell;

use float_lang::api;
use float_lang::value::{Dict, Value};
use float_lang::vm::Vm;

thread_local! {
    static OUT: RefCell<String> = RefCell::new(String::new());
    /// 线程表：下标就是 tid（0 起）。
    static THREADS: RefCell<Vec<Option<Vm>>> = RefCell::new(Vec::new());
    /// 宿主函数名 → 'static 名字（Value::Native 需要 'static）。
    static HOST_NAME_CACHE: RefCell<std::collections::HashMap<String, &'static str>> =
        RefCell::new(std::collections::HashMap::new());
}

const SRC_CAP: usize = 1 << 20;
static mut SRC_BUF: [u8; SRC_CAP] = [0u8; SRC_CAP];

const HOST_OUT_CAP: usize = 1 << 16;
static mut HOST_OUT: [u8; HOST_OUT_CAP] = [0u8; HOST_OUT_CAP];

#[link(wasm_import_module = "env")]
extern "C" {
    fn fl_host_call(
        name_ptr: *const u8,
        name_len: usize,
        args_ptr: *const u8,
        args_len: usize,
        out_ptr: *mut u8,
        out_cap: usize,
    ) -> i32;
}

fn set_out(s: String) {
    OUT.with(|o| *o.borrow_mut() = s);
}

fn leak_name(name: &str) -> &'static str {
    HOST_NAME_CACHE.with(|cache| {
        let mut c = cache.borrow_mut();
        if let Some(s) = c.get(name) {
            return *s;
        }
        let leaked: &'static str = Box::leak(name.to_string().into_boxed_str());
        c.insert(name.to_string(), leaked);
        leaked
    })
}

/* ───────── 值的 JSON 编解码（宿主桥用） ───────── */

fn json_escape(s: &str, out: &mut String) {
    out.push('"');
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

fn json_of(v: &Value, out: &mut String) {
    match v {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Int(i) => out.push_str(&i.to_string()),
        Value::Float(f) => {
            if f.is_finite() {
                out.push_str(&format!("{}", f));
            } else {
                out.push_str("null");
            }
        }
        Value::Str(s) => json_escape(s, out),
        Value::List(l) => {
            out.push('[');
            let items = l.borrow();
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                json_of(item, out);
            }
            out.push(']');
        }
        Value::Dict(d) => {
            out.push('{');
            let map = d.borrow();
            let mut first = true;
            for (k, val) in map.entries() {
                if !first {
                    out.push(',');
                }
                first = false;
                json_escape(k, out);
                out.push(':');
                json_of(val, out);
            }
            out.push('}');
        }
        _ => out.push_str("null"),
    }
}

struct JsonParser<'a> {
    b: &'a [u8],
    i: usize,
}

impl<'a> JsonParser<'a> {
    fn ws(&mut self) {
        while self.i < self.b.len() && matches!(self.b[self.i], b' ' | b'\n' | b'\r' | b'\t') {
            self.i += 1;
        }
    }

    fn value(&mut self) -> Result<Value, String> {
        self.ws();
        if self.i >= self.b.len() {
            return Err("宿主返回的 JSON 是空的".into());
        }
        match self.b[self.i] {
            b'n' => {
                self.expect("null")?;
                Ok(Value::Null)
            }
            b't' => {
                self.expect("true")?;
                Ok(Value::Bool(true))
            }
            b'f' => {
                self.expect("false")?;
                Ok(Value::Bool(false))
            }
            b'"' => self.string().map(|s| Value::Str(std::rc::Rc::new(s))),
            b'[' => self.array(),
            b'{' => self.object(),
            _ => self.number(),
        }
    }

    fn expect(&mut self, lit: &str) -> Result<(), String> {
        let bytes = lit.as_bytes();
        if self.b.len() >= self.i + bytes.len() && &self.b[self.i..self.i + bytes.len()] == bytes {
            self.i += bytes.len();
            Ok(())
        } else {
            Err(format!("宿主返回的 JSON 不合法（期望 {}）", lit))
        }
    }

    fn number(&mut self) -> Result<Value, String> {
        let start = self.i;
        while self.i < self.b.len()
            && matches!(self.b[self.i], b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9')
        {
            self.i += 1;
        }
        let text = std::str::from_utf8(&self.b[start..self.i]).map_err(|_| "JSON 数字不是 UTF-8")?;
        if text.is_empty() {
            return Err("宿主返回的 JSON 不合法（数字）".into());
        }
        if !text.contains('.') && !text.contains('e') && !text.contains('E') {
            if let Ok(i) = text.parse::<i64>() {
                return Ok(Value::Int(i));
            }
        }
        text.parse::<f64>().map(Value::Float).map_err(|_| format!("JSON 数字解析失败：{}", text))
    }

    fn string(&mut self) -> Result<String, String> {
        self.i += 1; // 开头的 "
        let mut out = String::new();
        while self.i < self.b.len() {
            let c = self.b[self.i];
            self.i += 1;
            match c {
                b'"' => return Ok(out),
                b'\\' => {
                    if self.i >= self.b.len() {
                        break;
                    }
                    let e = self.b[self.i];
                    self.i += 1;
                    match e {
                        b'n' => out.push('\n'),
                        b'r' => out.push('\r'),
                        b't' => out.push('\t'),
                        b'b' => out.push('\u{0008}'),
                        b'f' => out.push('\u{000c}'),
                        b'u' => {
                            if self.i + 4 <= self.b.len() {
                                let hex = std::str::from_utf8(&self.b[self.i..self.i + 4]).unwrap_or("");
                                if let Ok(code) = u32::from_str_radix(hex, 16) {
                                    if let Some(ch) = char::from_u32(code) {
                                        out.push(ch);
                                    }
                                    self.i += 4;
                                }
                            }
                        }
                        other => out.push(other as char),
                    }
                }
                _ => {
                    // 多字节 UTF-8：直接把这段有效字符串切片读出来
                    let start = self.i - 1;
                    while self.i < self.b.len() && self.b[self.i] != b'"' && self.b[self.i] != b'\\' {
                        self.i += 1;
                    }
                    let chunk = std::str::from_utf8(&self.b[start..self.i]).map_err(|_| "JSON 字符串不是 UTF-8")?;
                    out.push_str(chunk);
                }
            }
        }
        Err("宿主返回的 JSON 字符串没有闭合".into())
    }

    fn array(&mut self) -> Result<Value, String> {
        self.i += 1;
        let mut items: Vec<Value> = Vec::new();
        self.ws();
        if self.i < self.b.len() && self.b[self.i] == b']' {
            self.i += 1;
            return Ok(Value::List(std::rc::Rc::new(RefCell::new(items))));
        }
        loop {
            items.push(self.value()?);
            self.ws();
            if self.i < self.b.len() && self.b[self.i] == b',' {
                self.i += 1;
                continue;
            }
            if self.i < self.b.len() && self.b[self.i] == b']' {
                self.i += 1;
                return Ok(Value::List(std::rc::Rc::new(RefCell::new(items))));
            }
            return Err("宿主返回的 JSON 数组格式不对".into());
        }
    }

    fn object(&mut self) -> Result<Value, String> {
        self.i += 1;
        let mut dict = Dict::new();
        self.ws();
        if self.i < self.b.len() && self.b[self.i] == b'}' {
            self.i += 1;
            return Ok(Value::Dict(std::rc::Rc::new(RefCell::new(dict))));
        }
        loop {
            self.ws();
            let key = self.string()?;
            self.ws();
            if self.i >= self.b.len() || self.b[self.i] != b':' {
                return Err("宿主返回的 JSON 对象缺少冒号".into());
            }
            self.i += 1;
            let val = self.value()?;
            dict.set(std::rc::Rc::from(key.as_str()), val);
            self.ws();
            if self.i < self.b.len() && self.b[self.i] == b',' {
                self.i += 1;
                continue;
            }
            if self.i < self.b.len() && self.b[self.i] == b'}' {
                self.i += 1;
                return Ok(Value::Dict(std::rc::Rc::new(RefCell::new(dict))));
            }
            return Err("宿主返回的 JSON 对象格式不对".into());
        }
    }
}

fn parse_json(text: &str) -> Result<Value, String> {
    let mut p = JsonParser { b: text.as_bytes(), i: 0 };
    p.value()
}

fn host_impl(name: &str, args: &[Value]) -> Result<Value, String> {
    let mut payload = String::from("[");
    for (i, a) in args.iter().enumerate() {
        if i > 0 {
            payload.push(',');
        }
        json_of(a, &mut payload);
    }
    payload.push(']');

    let n = unsafe {
        fl_host_call(
            name.as_ptr(),
            name.len(),
            payload.as_ptr(),
            payload.len(),
            std::ptr::addr_of_mut!(HOST_OUT) as *mut u8,
            HOST_OUT_CAP,
        )
    };
    if n < 0 {
        return Err(format!("宿主调用 {} 失败：返回缓冲不够", name));
    }
    let bytes = unsafe { std::slice::from_raw_parts(std::ptr::addr_of!(HOST_OUT) as *const u8, n as usize) };
    let text = std::str::from_utf8(bytes).map_err(|_| format!("宿主调用 {} 返回值不是 UTF-8", name))?;
    parse_json(text)
}

/* ───────── 导出给 JS 的 API ───────── */

/// 源码输入缓冲（JS 先写进来，最多 SRC_CAP 字节）。
#[no_mangle]
pub extern "C" fn copper_src_ptr() -> *mut u8 {
    std::ptr::addr_of_mut!(SRC_BUF) as *mut u8
}

#[no_mangle]
pub extern "C" fn copper_src_cap() -> usize {
    SRC_CAP
}

#[no_mangle]
pub extern "C" fn copper_out_ptr() -> *const u8 {
    OUT.with(|o| o.borrow().as_ptr())
}

#[no_mangle]
pub extern "C" fn copper_out_len() -> usize {
    OUT.with(|o| o.borrow().len())
}

/// 用输入缓冲里的源码开一个线程（编译 + boot + 挂宿主函数）。
/// 返回 tid（>=0）；-1 = 编译失败，-2 = 源码不是 UTF-8，-3 = 启动失败。
#[no_mangle]
pub extern "C" fn copper_new_thread(len: usize) -> i32 {
    if len > SRC_CAP {
        set_out("源码超过 1MB 缓冲".into());
        return -1;
    }
    let bytes = unsafe { std::slice::from_raw_parts(std::ptr::addr_of!(SRC_BUF) as *const u8, len) };
    let src = match std::str::from_utf8(bytes) {
        Ok(s) => s.to_string(),
        Err(_) => {
            set_out("源码不是合法 UTF-8".into());
            return -2;
        }
    };

    // 整个嵌入层共用一个宿主回调（单线程 wasm，回调按线程 tid 只是透传给 JS）。
    float_lang::host::set_host_call(Some(Box::new(|name, args| host_impl(name, args))));

    let chunk = match api::compile_source("main.co", &src, None) {
        Ok(c) => c,
        Err(e) => {
            set_out(format!("第 {} 行：{}", e.span.line, e.message));
            return -1;
        }
    };
    let names: Vec<String> = chunk
        .global_names
        .iter()
        .filter(|n| n.starts_with("__h_"))
        .map(|n| n.to_string())
        .collect();

    let mut vm = Vm::new(chunk);
    vm.set_max_steps(200_000_000);
    if let Err(e) = vm.boot() {
        set_out(format!("第 {} 行：{}", e.span.line, e.message));
        return -3;
    }
    for name in names {
        let leaked = leak_name(&name);
        vm.set_global(&name, Value::Native(leaked));
    }

    THREADS.with(|t| {
        let mut list = t.borrow_mut();
        if let Some(pos) = list.iter().position(|x| x.is_none()) {
            list[pos] = Some(vm);
            pos as i32
        } else {
            list.push(Some(vm));
            (list.len() - 1) as i32
        }
    })
}

#[no_mangle]
pub extern "C" fn copper_thread_dispose(tid: i32) {
    if tid < 0 {
        return;
    }
    THREADS.with(|t| {
        let mut list = t.borrow_mut();
        if let Some(slot) = list.get_mut(tid as usize) {
            *slot = None;
        }
    });
}

#[no_mangle]
pub extern "C" fn copper_reset_all() {
    THREADS.with(|t| t.borrow_mut().clear());
}

/// 调线程里的一个函数（编辑器每帧调 `__run` / 启动时调脚本入口）。
/// 返回 0 成功；1 运行出错（文本进输出缓冲）；2 没有这个线程；3 找不到函数。
#[no_mangle]
pub extern "C" fn copper_thread_call(tid: i32, fn_ptr: *const u8, fn_len: usize) -> i32 {
    if tid < 0 {
        return 2;
    }
    let bytes = unsafe { std::slice::from_raw_parts(fn_ptr, fn_len) };
    let name = match std::str::from_utf8(bytes) {
        Ok(s) => s.to_string(),
        Err(_) => {
            set_out("函数名不是合法 UTF-8".into());
            return 1;
        }
    };
    let res = THREADS.with(|t| {
        let mut list = t.borrow_mut();
        let vm = match list.get_mut(tid as usize).and_then(|x| x.as_mut()) {
            Some(v) => v,
            None => return 2,
        };
        match vm.call(&name, Vec::new()) {
            Ok(o) => {
                if o.output.is_empty() {
                    set_out(String::new());
                } else {
                    set_out(o.output);
                }
                0
            }
            Err(e) => {
                set_out(format!("第 {} 行：{}", e.span.line, e.message));
                1
            }
        }
    });
    res
}

/// 读线程里的全局变量（整数）。没有/不是整数返回 -1。
#[no_mangle]
pub extern "C" fn copper_thread_pc(tid: i32) -> i64 {
    if tid < 0 {
        return -1;
    }
    THREADS.with(|t| {
        let list = t.borrow();
        match list.get(tid as usize).and_then(|x| x.as_ref()) {
            Some(vm) => match vm.get_global("__pc") {
                Some(Value::Int(i)) => i,
                Some(Value::Float(f)) => f as i64,
                _ => -1,
            },
            None => -1,
        }
    })
}

/// 读线程里的一个全局变量，结果按 JSON 写进输出缓冲。找不到写 "null"。
#[no_mangle]
pub extern "C" fn copper_thread_global_json(tid: i32, name_ptr: *const u8, name_len: usize) -> i32 {
    if tid < 0 {
        return 2;
    }
    let name = match unsafe { std::str::from_utf8(std::slice::from_raw_parts(name_ptr, name_len)) } {
        Ok(s) => s.to_string(),
        Err(_) => {
            set_out("null".into());
            return 1;
        }
    };
    THREADS.with(|t| {
        let list = t.borrow();
        match list.get(tid as usize).and_then(|x| x.as_ref()) {
            Some(vm) => {
                let mut s = String::new();
                match vm.get_global(&name) {
                    Some(v) => json_of(&v, &mut s),
                    None => s.push_str("null"),
                }
                set_out(s);
                0
            }
            None => {
                set_out("null".into());
                2
            }
        }
    })
}

/// 写线程里的一个全局变量，值按 JSON 传入。返回 1 成功 / 0 失败 / 2 无线程。
#[no_mangle]
pub extern "C" fn copper_thread_set_global_json(
    tid: i32,
    name_ptr: *const u8,
    name_len: usize,
    val_ptr: *const u8,
    val_len: usize,
) -> i32 {
    if tid < 0 {
        return 2;
    }
    let name = match unsafe { std::str::from_utf8(std::slice::from_raw_parts(name_ptr, name_len)) } {
        Ok(s) => s.to_string(),
        Err(_) => return 0,
    };
    let valtext = match unsafe { std::str::from_utf8(std::slice::from_raw_parts(val_ptr, val_len)) } {
        Ok(s) => s,
        Err(_) => return 0,
    };
    let val = match parse_json(valtext) {
        Ok(v) => v,
        Err(_) => return 0,
    };
    THREADS.with(|t| {
        let mut list = t.borrow_mut();
        match list.get_mut(tid as usize).and_then(|x| x.as_mut()) {
            Some(vm) => {
                if vm.set_global(&name, val) {
                    1
                } else {
                    0
                }
            }
            None => 2,
        }
    })
}

/// 宿主错误也走一遍错误信息（调试用）
#[no_mangle]
pub extern "C" fn copper_set_out_test() {
    set_out(String::from("ok"));
}