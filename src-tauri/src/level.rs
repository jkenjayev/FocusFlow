//! macOS window levels, collection behaviour and presentation options.
//!
//! Tauri's `always_on_top` is NSFloatingWindowLevel (3): below the menu bar, so a "full-screen"
//! overlay at that level leaves the menu bar visible and lets other desktops show through.
//! Everything here is applied on the main thread (AppKit requires it).

/// The notch island: over the menu bar.
pub const MAIN_MENU: isize = 25;
/// NSScreenSaverWindowLevel: above the menu bar and the Dock. The break overlay lives here.
pub const OVERLAY: isize = 1000;
/// One above the overlay, so the menu-bar popover stays reachable during a break.
pub const POPOVER: isize = 1001;
/// Above everything, the break overlay included: the 2 pt music window must never be covered, or
/// macOS counts its page as hidden and suspends the video (it then refuses to resume).
pub const PLAYER: isize = 1002;

/// NSWindowAnimationBehaviorNone: the window appears and disappears without the system's zoom.
pub const NO_ANIMATION: isize = 2;

// NSWindowCollectionBehavior bits
pub const CAN_JOIN_ALL_SPACES: usize = 1 << 0;
pub const STATIONARY: usize = 1 << 4;
pub const IGNORES_CYCLE: usize = 1 << 6;
pub const FULL_SCREEN_AUXILIARY: usize = 1 << 8;
/// Present on every desktop (Space), stays put while Spaces slide, shows over full-screen apps,
/// and is skipped by the window cycler.
pub const OVERLAY_BEHAVIOR: usize = CAN_JOIN_ALL_SPACES | STATIONARY | IGNORES_CYCLE | FULL_SCREEN_AUXILIARY;

// NSApplicationPresentationOptions bits
pub const HIDE_DOCK: usize = 1 << 1;
pub const HIDE_MENU_BAR: usize = 1 << 3;
pub const DISABLE_PROCESS_SWITCHING: usize = 1 << 5; // Cmd+Tab
// Kept only to document what BREAK_LOCK deliberately leaves enabled (tests assert it).
#[cfg(test)]
pub const DISABLE_FORCE_QUIT: usize = 1 << 6;
#[cfg(test)]
pub const DISABLE_SESSION_TERMINATION: usize = 1 << 7;
pub const DISABLE_HIDE_APPLICATION: usize = 1 << 8; // Cmd+H
/// While a break overlay is up: no menu bar, no Dock, no app switching. Force Quit and
/// log out are deliberately NOT disabled: the user can always get out in an emergency.
pub const BREAK_LOCK: usize = HIDE_DOCK | HIDE_MENU_BAR | DISABLE_PROCESS_SWITCHING | DISABLE_HIDE_APPLICATION;

#[cfg(target_os = "macos")]
mod mac {
    use objc2::runtime::AnyObject;

    /// NSWindow `setLevel:` on the main thread.
    pub fn set(win: &tauri::WebviewWindow, level: isize) {
        let w = win.clone();
        let _ = win.run_on_main_thread(move || {
            if let Ok(ptr) = w.ns_window() {
                // SAFETY: the live NSWindow of this webview window, on the main thread; NSInteger arg.
                unsafe {
                    let obj: *mut AnyObject = ptr.cast();
                    if !obj.is_null() {
                        let _: () = objc2::msg_send![obj, setLevel: level];
                    }
                }
            }
        });
    }

    /// NSWindow `setAlphaValue:` on the main thread.
    pub fn set_alpha(win: &tauri::WebviewWindow, alpha: f64) {
        let w = win.clone();
        let _ = win.run_on_main_thread(move || {
            if let Ok(ptr) = w.ns_window() {
                // SAFETY: as above; CGFloat argument.
                unsafe {
                    let obj: *mut AnyObject = ptr.cast();
                    if !obj.is_null() {
                        let _: () = objc2::msg_send![obj, setAlphaValue: alpha];
                    }
                }
            }
        });
    }

    /// NSWindow `setAnimationBehavior:` on the main thread (2 = none: no system zoom when it opens or closes).
    pub fn set_no_animation(win: &tauri::WebviewWindow) {
        let w = win.clone();
        let _ = win.run_on_main_thread(move || {
            if let Ok(ptr) = w.ns_window() {
                // SAFETY: as above; NSWindowAnimationBehaviorNone is 2 (NSInteger).
                unsafe {
                    let obj: *mut AnyObject = ptr.cast();
                    if !obj.is_null() {
                        let _: () = objc2::msg_send![obj, setAnimationBehavior: super::NO_ANIMATION];
                    }
                }
            }
        });
    }

    /// NSWindow `setCollectionBehavior:` on the main thread.
    pub fn set_behavior(win: &tauri::WebviewWindow, mask: usize) {
        let w = win.clone();
        let _ = win.run_on_main_thread(move || {
            if let Ok(ptr) = w.ns_window() {
                // SAFETY: as above; NSUInteger bitmask.
                unsafe {
                    let obj: *mut AnyObject = ptr.cast();
                    if !obj.is_null() {
                        let _: () = objc2::msg_send![obj, setCollectionBehavior: mask];
                    }
                }
            }
        });
    }

    /// NSApplication `setPresentationOptions:` (0 = default) and activation, on the main thread.
    pub fn set_presentation(app: &tauri::AppHandle, options: usize) {
        let _ = app.run_on_main_thread(move || {
            // SAFETY: NSApplication.sharedApplication on the main thread; documented option bits,
            // HideMenuBar always together with HideDock (required by AppKit).
            unsafe {
                let ns_app: *mut AnyObject = objc2::msg_send![objc2::class!(NSApplication), sharedApplication];
                if !ns_app.is_null() {
                    let _: () = objc2::msg_send![ns_app, setPresentationOptions: options];
                    if options != 0 {
                        let _: () = objc2::msg_send![ns_app, activateIgnoringOtherApps: true];
                    }
                }
            }
        });
    }
}

#[cfg(target_os = "macos")]
pub use mac::{set, set_alpha, set_behavior, set_no_animation, set_presentation};

#[cfg(not(target_os = "macos"))]
pub fn set(_win: &tauri::WebviewWindow, _level: isize) {}
#[cfg(not(target_os = "macos"))]
pub fn set_alpha(_win: &tauri::WebviewWindow, _alpha: f64) {}
#[cfg(not(target_os = "macos"))]
pub fn set_no_animation(_win: &tauri::WebviewWindow) {}
#[cfg(not(target_os = "macos"))]
pub fn set_behavior(_win: &tauri::WebviewWindow, _mask: usize) {}
#[cfg(not(target_os = "macos"))]
pub fn set_presentation(_app: &tauri::AppHandle, _options: usize) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_overlay_covers_the_menu_bar_and_dock_and_the_popover_stays_above_it() {
        assert!(OVERLAY > 24, "must be above NSMainMenuWindowLevel (24) to cover the menu bar");
        assert!(OVERLAY >= 1000, "NSScreenSaverWindowLevel covers the Dock too");
        assert!(MAIN_MENU > 3);
        assert!(POPOVER > OVERLAY);
    }

    #[test]
    fn the_music_window_stays_above_the_break_overlay() {
        assert!(PLAYER > OVERLAY && PLAYER > POPOVER);
    }

    #[test]
    fn the_overlay_is_on_every_desktop_and_over_full_screen_apps() {
        for bit in [CAN_JOIN_ALL_SPACES, STATIONARY, FULL_SCREEN_AUXILIARY] {
            assert_ne!(OVERLAY_BEHAVIOR & bit, 0);
        }
    }

    #[test]
    fn break_lock_hides_the_menu_bar_only_together_with_the_dock() {
        assert_ne!(BREAK_LOCK & HIDE_MENU_BAR, 0);
        assert_ne!(BREAK_LOCK & HIDE_DOCK, 0, "AppKit raises an exception for HideMenuBar without HideDock");
        assert_ne!(BREAK_LOCK & DISABLE_PROCESS_SWITCHING, 0);
    }

    #[test]
    fn break_lock_never_removes_the_emergency_exits() {
        assert_eq!(BREAK_LOCK & DISABLE_FORCE_QUIT, 0);
        assert_eq!(BREAK_LOCK & DISABLE_SESSION_TERMINATION, 0);
    }

    #[test]
    fn the_overlay_opens_without_a_system_animation() {
        // NSWindowAnimationBehaviorNone
        assert_eq!(NO_ANIMATION, 2);
    }

    #[test]
    fn option_bits_match_appkit() {
        // NSApplicationPresentationHideDock = 1<<1, HideMenuBar = 1<<3, DisableProcessSwitching = 1<<5
        assert_eq!((HIDE_DOCK, HIDE_MENU_BAR, DISABLE_PROCESS_SWITCHING), (2, 8, 32));
        // NSWindowCollectionBehaviorCanJoinAllSpaces = 1<<0, Stationary = 1<<4, FullScreenAuxiliary = 1<<8
        assert_eq!((CAN_JOIN_ALL_SPACES, STATIONARY, FULL_SCREEN_AUXILIARY), (1, 16, 256));
    }
}
