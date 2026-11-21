//! Copper 嵌入层 v0 —— 把 float-lang 包成一个可以被 JS 直接调的 wasm 模块。
//!
//! 目标：不装任何环境，编辑器里内嵌一个 .wasm 就能跑 Copper。
//! 约定：字符串进 wasm 用 (ptr,len)，出 wasm 用「输出缓冲 + ptr/len 取回」。

use std::cell::RefCell;

thread_local! {
    static OUT: RefCell<String> = RefCell::new(String::new());
    /// JS 侧写源码用的固定缓冲（64 KB，够放一个工程的全部脚本片段）
    static SRC: RefCell<Box<[u8; 65536]>> = RefCell::new(Box::new([0u8; 65536]));
}

fn set_out(s: String) {
    OUT.with(|o| *o.borrow_mut() = s);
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

/// 版本号占位，方便 JS 侧自检
#[no_mangle]
pub extern "C" fn copper_version() -> u32 {
    (1 << 16) | 1
}
