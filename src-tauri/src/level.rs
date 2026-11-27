//! macOS window levels. Tauri's `always_on_top` is NSFloatingWindowLevel (3), which sits below
//! the menu bar; windows that must draw over it (notch island, menu-bar popover) need more.

/// Above normal floating windows and the break overlay (3).
pub const MAIN_MENU: isize = 25;
/// NSPopUpMenuWindowLevel: above the island, the break overlay and ordinary pop-ups.
pub const POP_UP_MENU: isize = 101;

#[cfg(target_os = "macos")]
pub fn set(win: &tauri::WebviewWindow, level: isize) {
    if let Ok(ptr) = win.ns_window() {
        // SAFETY: `ptr` is the live NSWindow of this webview window; setLevel: takes an NSInteger.
        unsafe {
            let w: *mut objc2::runtime::AnyObject = ptr.cast();
            if !w.is_null() {
                let _: () = objc2::msg_send![w, setLevel: level];
            }
        }
    }
}

#[cfg(not(target_os = "macos"))]
pub fn set(_win: &tauri::WebviewWindow, _level: isize) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn popover_is_above_island_which_is_above_floating_windows() {
        assert!(POP_UP_MENU > MAIN_MENU);
        assert!(MAIN_MENU > 3, "must be above NSFloatingWindowLevel");
    }
}
