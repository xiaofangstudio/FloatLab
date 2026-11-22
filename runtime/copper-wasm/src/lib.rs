//! Copper 嵌入层 v0 —— 把 float-lang 包成一个可以被 JS 直接调的 wasm 模块。
//!
//! 目标：不装任何环境，编辑器里内嵌一个 .wasm 就能跑 Copper。
//! 约定：字符串进 wasm 用 (ptr,len)，出 wasm 用「输出缓冲 + ptr/len 取回」。

use std::cell::RefCell;

thread_local! {
    static OUT: RefCell<String> = RefCell::new(String::new());
    /// JS 侧写源码用的固定缓冲（64 KB，够放一个工程的全部脚本片段）
    static SRC: RefCell<Box<[u8; 65536]>> = RefCell::new(Box::new([0u8; 65536]));
    /// 持久 VM：加载一次，逐帧调用。FloatLab 2D 引擎用这条路径。
    static VM: RefCell<Option<float_lang::api::PersistentVm>> = RefCell::new(None);
}

fn set_out(s: String) {
    OUT.with(|o| *o.borrow_mut() = s);
}

fn read_utf8(ptr: *const u8, len: usize) -> Result<String, ()> {
    let bytes = unsafe { std::slice::from_raw_parts(ptr, len) };
    std::str::from_utf8(bytes).map(|s| s.to_string()).map_err(|_| ())
}

fn format_error(e: float_lang::FloatError) -> String {
    format!("第 {} 行：{}", e.span.line, e.message)
}

/// 跑一段 Copper 源码。返回码：0 = 成功，1 = 编译/运行出错（错误文本进输出缓冲）。
#[no_mangle]
pub extern "C" fn copper_run(src_ptr: *const u8, src_len: usize) -> u32 {
    let bytes = unsafe { std::slice::from_raw_parts(src_ptr, src_len) };
    let src = match std::str::from_utf8(bytes) {
        Ok(s) => s.to_string(),
        Err(_) => {
            set_out("源码不是合法 UTF-8".to_string());
            return 1;
        }
    };

    match float_lang::api::run_from_with_input("main.cw", &src, None, Vec::new()) {
        Ok(out) => {
            let mut text = out.output;
            if text.is_empty() {
                text = out.value.to_display();
            }
            set_out(text);
            0
        }
        Err(e) => {
            set_out(format!("第 {} 行：{}", e.span.line, e.message));
            1
        }
    }
}

/// 输出缓冲的指针（JS 侧用 Uint8Array 读）
#[no_mangle]
pub extern "C" fn copper_out_ptr() -> *const u8 {
    OUT.with(|o| o.borrow().as_ptr())
}

/// 源码输入缓冲的指针（JS 侧先把源码写进这块内存）
#[no_mangle]
pub extern "C" fn copper_src_ptr() -> *mut u8 {
    SRC.with(|s| s.borrow_mut().as_mut_ptr())
}

/// 输出缓冲的字节长度
#[no_mangle]
pub extern "C" fn copper_out_len() -> usize {
    OUT.with(|o| o.borrow().len())
}

/// 加载一个持久 Copper VM：编译源码、执行顶层，保留全局变量和函数。
/// 返回码：0 = 成功，1 = 失败（错误文本进输出缓冲）。
#[no_mangle]
pub extern "C" fn copper_vm_load(src_ptr: *const u8, src_len: usize) -> u32 {
    let src = match read_utf8(src_ptr, src_len) {
        Ok(s) => s,
        Err(_) => {
            set_out("源码不是合法 UTF-8".to_string());
            return 1;
        }
    };

    match float_lang::api::PersistentVm::load(
        "main.cw",
        &src,
        None,
        std::collections::HashMap::new(),
    ) {
        Ok(vm) => {
            VM.with(|cell| *cell.borrow_mut() = Some(vm));
            set_out(String::new());
            0
        }
        Err(e) => {
            set_out(format_error(e));
            1
        }
    }
}

/// 在持久 VM 上调用一个无参函数（on_start / on_update / on_destroy…）。
/// 返回码：0 = 成功；1 = 失败；2 = 还没加载 VM。
#[no_mangle]
pub extern "C" fn copper_vm_call(name_ptr: *const u8, name_len: usize) -> u32 {
    call_vm(name_ptr, name_len, None)
}

/// 带一个整数参数调用（例如实体句柄）。返回码同上。
#[no_mangle]
pub extern "C" fn copper_vm_call_i64(
    name_ptr: *const u8,
    name_len: usize,
    arg: i64,
) -> u32 {
    call_vm(name_ptr, name_len, Some(arg))
}

fn call_vm(name_ptr: *const u8, name_len: usize, arg: Option<i64>) -> u32 {
    let name = match read_utf8(name_ptr, name_len) {
        Ok(s) => s,
        Err(_) => {
            set_out("函数名不是合法 UTF-8".to_string());
            return 1;
        }
    };

    let result = VM.with(|cell| {
        let mut slot = cell.borrow_mut();
        let vm = match slot.as_mut() {
            Some(vm) => vm,
            None => return Err("Copper VM 还没有加载".to_string()),
        };
        let outcome = match arg {
            Some(v) => vm.call_with(&name, vec![float_lang::Value::Int(v)]).map_err(format_error)?,
            None => vm.call(&name).map_err(format_error)?,
        };
        Ok(outcome)
    });

    match result {
        Ok(out) => {
            let mut text = out.output;
            if text.is_empty() {
                text = out.value.to_display();
            }
            set_out(text);
            0
        }
        Err(e) => {
            set_out(e);
            1
        }
    }
}

/// 当前是否已经加载持久 VM。
#[no_mangle]
pub extern "C" fn copper_vm_loaded() -> u32 {
    VM.with(|cell| u32::from(cell.borrow().is_some()))
}

/// 当前 VM 里是否存在可调用的顶层函数。
#[no_mangle]
pub extern "C" fn copper_vm_has_fn(name_ptr: *const u8, name_len: usize) -> u32 {
    let name = match read_utf8(name_ptr, name_len) {
        Ok(s) => s,
        Err(_) => return 0,
    };
    VM.with(|cell| {
        let slot = cell.borrow();
        let vm = match slot.as_ref() {
            Some(vm) => vm,
            None => return 0,
        };
        u32::from(vm.has_fn(&name))
    })
}

/// 读全局变量为浮点数；未知或非数字返回 NaN。
#[no_mangle]
pub extern "C" fn copper_vm_get_global_f64(name_ptr: *const u8, name_len: usize) -> f64 {
    let name = match read_utf8(name_ptr, name_len) {
        Ok(s) => s,
        Err(_) => return f64::NAN,
    };
    VM.with(|cell| {
        let slot = cell.borrow();
        let vm = match slot.as_ref() {
            Some(vm) => vm,
            None => return f64::NAN,
        };
        match vm.get_global(&name) {
            Some(float_lang::Value::Int(v)) => v as f64,
            Some(float_lang::Value::Float(v)) => v,
            Some(float_lang::Value::Bool(v)) => if v { 1.0 } else { 0.0 },
            _ => f64::NAN,
        }
    })
}

/// 读全局变量为文本。返回 0 成功（文本进输出缓冲），1 失败。
#[no_mangle]
pub extern "C" fn copper_vm_get_global_str(name_ptr: *const u8, name_len: usize) -> u32 {
    let name = match read_utf8(name_ptr, name_len) {
        Ok(s) => s,
        Err(_) => return 1,
    };
    VM.with(|cell| {
        let slot = cell.borrow();
        let vm = match slot.as_ref() {
            Some(vm) => vm,
            None => return 1,
        };
        match vm.get_global(&name) {
            Some(value) => {
                set_out(value.to_display());
                0
            }
            None => 1,
        }
    })
}

/// 写全局变量为文本。返回 0 成功，1 失败。
#[no_mangle]
pub extern "C" fn copper_vm_set_global_str(
    name_ptr: *const u8,
    name_len: usize,
    value_ptr: *const u8,
    value_len: usize,
) -> u32 {
    let name = match read_utf8(name_ptr, name_len) {
        Ok(s) => s,
        Err(_) => return 1,
    };
    let value = match read_utf8(value_ptr, value_len) {
        Ok(s) => s,
        Err(_) => return 1,
    };
    VM.with(|cell| {
        let mut slot = cell.borrow_mut();
        let vm = match slot.as_mut() {
            Some(vm) => vm,
            None => return 1,
        };
        if vm.set_global(&name, float_lang::Value::Str(value.into())) {
            0
        } else {
            1
        }
    })
}

/// 写全局变量为浮点数。返回 0 成功，1 失败（变量没声明或 VM 未加载）。
#[no_mangle]
pub extern "C" fn copper_vm_set_global_f64(
    name_ptr: *const u8,
    name_len: usize,
    value: f64,
) -> u32 {
    let name = match read_utf8(name_ptr, name_len) {
        Ok(s) => s,
        Err(_) => return 1,
    };
    VM.with(|cell| {
        let mut slot = cell.borrow_mut();
        let vm = match slot.as_mut() {
            Some(vm) => vm,
            None => return 1,
        };
        if vm.set_global(&name, float_lang::Value::Float(value)) {
            0
        } else {
            1
        }
    })
}

/// 写全局变量为整数。返回 0 成功，1 失败。
#[no_mangle]
pub extern "C" fn copper_vm_set_global_i64(
    name_ptr: *const u8,
    name_len: usize,
    value: i64,
) -> u32 {
    let name = match read_utf8(name_ptr, name_len) {
        Ok(s) => s,
        Err(_) => return 1,
    };
    VM.with(|cell| {
        let mut slot = cell.borrow_mut();
        let vm = match slot.as_mut() {
            Some(vm) => vm,
            None => return 1,
        };
        if vm.set_global(&name, float_lang::Value::Int(value)) {
            0
        } else {
            1
        }
    })
}

/// 销毁持久 VM，释放全局值、闭包和手动内存。
#[no_mangle]
pub extern "C" fn copper_vm_dispose() {
    VM.with(|cell| *cell.borrow_mut() = None);
    set_out(String::new());
}

/// 版本号占位，方便 JS 侧自检
#[no_mangle]
pub extern "C" fn copper_version() -> u32 {
    (1 << 16) | 1
}
