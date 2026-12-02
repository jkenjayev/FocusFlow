//! The menu-bar popover: a small card under the tray timer with the countdown, a play/pause
//! button and a summary of the day. It is created once, then shown and hidden. It uses the
//! highest window level we use anywhere, closes when it loses focus, and its buttons can only
//! send a fixed set of actions to the app.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "popover";
/// Logical points.
pub const SIZE: (f64, f64) = (310.0, 500.0);
/// The page reports how tall its content is; the window never gets smaller than this.
const MIN_HEIGHT: f64 = 300.0;
const MARGIN: f64 = 8.0;
/// A click on the tray icon right after the popover closed itself (focus loss) is the same
/// click that closed it: do not reopen.
const REOPEN_GUARD: Duration = Duration::from_millis(300);

#[derive(Default)]
pub struct PopoverState {
    pub hidden_at: Mutex<Option<Instant>>,
    /// Last height (logical points) the page asked for; 0 until it has asked.
    pub fitted_height: Mutex<f64>,
}

/// Height the window should get for content of `requested` points when `available` points are
/// free below its top edge. Never trusts the number: NaN/infinite fall back to the default.
pub fn fit_height(requested: f64, available: f64) -> f64 {
    if !requested.is_finite() {
        return SIZE.1;
    }
    let max = if available.is_finite() { available.max(MIN_HEIGHT) } else { SIZE.1 };
    requested.clamp(MIN_HEIGHT, max)
}

/// The page grew or shrank (a quote card appeared, goals were added): resize the window to fit,
/// keeping its top edge under the tray icon, so nothing is cut off.
pub fn fit(app: &AppHandle, requested: f64) -> Result<(), String> {
    let win = app.get_webview_window(LABEL).ok_or("popover not created")?;
    let monitor = win.current_monitor().map_err(|e| e.to_string())?.ok_or("no monitor")?;
    let scale = monitor.scale_factor();
    let top = win.outer_position().map_err(|e| e.to_string())?.y as f64;
    let bottom = f64::from(monitor.position().y) + f64::from(monitor.size().height);
    let available = (bottom - top) / scale - MARGIN;
    let height = fit_height(requested, available);
    if let Some(state) = app.try_state::<PopoverState>() {
        if let Ok(mut g) = state.fitted_height.lock() {
            *g = height;
        }
    }
    win.set_size(LogicalSize::new(SIZE.0, height)).map_err(|e| e.to_string())
}

/// Where the popover goes: centred under the tray icon, kept fully on the monitor.
/// All values in physical pixels. `mon` = (x, y, width, height).
pub fn position(anchor: (f64, f64, f64, f64), win: (f64, f64), mon: (f64, f64, f64, f64), margin: f64) -> (i32, i32) {
    let (ax, ay, aw, ah) = anchor;
    let (ww, wh) = win;
    let (mx, my, mw, mh) = mon;
    let min_x = mx + margin;
    let max_x = (mx + mw - ww - margin).max(min_x);
    let x = (ax + aw / 2.0 - ww / 2.0).clamp(min_x, max_x);
    let min_y = my + margin;
    let max_y = (my + mh - wh - margin).max(min_y);
    let y = (ay + ah + 4.0).clamp(min_y, max_y);
    (x.round() as i32, y.round() as i32)
}

pub fn valid_action(id: &str) -> bool {
    matches!(id, "toggle" | "skip" | "break" | "open" | "settings" | "dashboard" | "redo" | "close" | "like" | "music" | "quit")
}

/// True when this click should be ignored because the popover just closed itself.
pub fn is_closing_click(hidden_at: Option<Instant>, now: Instant) -> bool {
    hidden_at.map(|t| now.duration_since(t) < REOPEN_GUARD).unwrap_or(false)
}

fn anchor_px(rect: &tauri::Rect, scale: f64) -> (f64, f64, f64, f64) {
    let p = rect.position.to_physical::<f64>(scale);
    let s = rect.size.to_physical::<f64>(scale);
    (p.x, p.y, s.width, s.height)
}

pub fn is_visible(app: &AppHandle) -> bool {
    app.get_webview_window(LABEL).and_then(|w| w.is_visible().ok()).unwrap_or(false)
}

pub fn hide(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        if w.is_visible().unwrap_or(false) {
            if let Some(state) = app.try_state::<PopoverState>() {
                if let Ok(mut g) = state.hidden_at.lock() {
                    *g = Some(Instant::now());
                }
            }
            let _ = w.hide();
        }
    }
}

pub fn is_timer_paused(app: &AppHandle) -> bool {
    crate::island::last_state(app).map(|j| crate::island::is_paused(&j)).unwrap_or(false)
}

/// Tray click: open under the icon, or close if already open.
pub fn toggle(app: &AppHandle, rect: &tauri::Rect, resume_if_paused: bool) {
    if is_visible(app) {
        hide(app);
        return;
    }
    let hidden_at = app.try_state::<PopoverState>().and_then(|s| s.hidden_at.lock().ok().and_then(|g| *g));
    if is_closing_click(hidden_at, Instant::now()) {
        return;
    }
    // A paused timer resumes the moment its menu-bar item is clicked, and the popover opens
    // already showing the running countdown.
    if resume_if_paused && is_timer_paused(app) {
        let _ = app.emit_to("main", "tray-action", "start".to_string());
    }
    let _ = show(app, rect);
}

fn show(app: &AppHandle, rect: &tauri::Rect) -> Result<(), String> {
    // Pick the monitor under the tray icon; fall back to the primary one.
    let probe = rect.position.to_physical::<f64>(1.0);
    let monitor = app
        .monitor_from_point(probe.x, probe.y)
        .ok()
        .flatten()
        .or_else(|| app.primary_monitor().ok().flatten())
        .ok_or("no monitor")?;
    let scale = monitor.scale_factor();
    let anchor = anchor_px(rect, scale);
    let height = app
        .try_state::<PopoverState>()
        .and_then(|st| st.fitted_height.lock().ok().map(|g| *g))
        .filter(|h| *h >= MIN_HEIGHT)
        .unwrap_or(SIZE.1);
    let win_px = (SIZE.0 * scale, height * scale);
    let mon = (
        f64::from(monitor.position().x),
        f64::from(monitor.position().y),
        f64::from(monitor.size().width),
        f64::from(monitor.size().height),
    );
    let (x, y) = position(anchor, win_px, mon, MARGIN * scale);

    let win = match app.get_webview_window(LABEL) {
        Some(w) => w,
        None => {
            let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("popover.html".into()))
                .title("FocusFlow")
                .decorations(false)
                .transparent(true)
                .shadow(false)
                .resizable(false)
                .minimizable(false)
                .closable(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .visible_on_all_workspaces(true)
                .accept_first_mouse(true)
                .visible(false)
                .build()
                .map_err(|e| e.to_string())?;
            crate::level::set(&w, crate::level::POPOVER);
            w
        }
    };
    let _ = win.set_size(PhysicalSize::new(win_px.0.round() as u32, win_px.1.round() as u32));
    let _ = win.set_position(PhysicalPosition::new(x, y));
    let _ = win.show();
    let _ = win.set_focus();
    Ok(())
}

/// Buttons in the popover. Only these ids are accepted.
pub fn action(app: &AppHandle, id: &str, show_main: impl Fn(&AppHandle)) -> Result<(), String> {
    if !valid_action(id) {
        return Err("invalid popover action".into());
    }
    match id {
        "open" => {
            hide(app);
            show_main(app);
        }
        "settings" | "dashboard" => {
            hide(app);
            show_main(app);
            let _ = app.emit_to("main", "tray-action", id.to_string());
        }
        "close" => hide(app),
        "quit" => app.exit(0),
        other => {
            // toggle / skip / redo / like: the app decides (firm mode may refuse skip and redo).
            let _ = app.emit_to("main", "tray-action", other.to_string());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const MON: (f64, f64, f64, f64) = (0.0, 0.0, 3024.0, 1964.0);

    #[test]
    fn fit_height_follows_the_content_within_limits() {
        assert_eq!(fit_height(560.0, 900.0), 560.0);
        assert_eq!(fit_height(100.0, 900.0), MIN_HEIGHT, "never smaller than the minimum");
        assert_eq!(fit_height(2000.0, 700.0), 700.0, "never taller than the screen below the tray");
        assert_eq!(fit_height(500.0, 100.0), MIN_HEIGHT, "a tiny screen still gets the minimum");
    }

    #[test]
    fn fit_height_never_trusts_bad_numbers() {
        assert_eq!(fit_height(f64::NAN, 900.0), SIZE.1);
        assert_eq!(fit_height(f64::INFINITY, 900.0), SIZE.1);
        assert_eq!(fit_height(-5.0, 900.0), MIN_HEIGHT);
        assert_eq!(fit_height(560.0, f64::NAN), 500.0_f64.max(MIN_HEIGHT).min(560.0));
    }

    #[test]
    fn opens_centred_under_the_tray_icon() {
        // icon 40 wide at x=2400, bar 74 high; window 620 x 960
        let (x, y) = position((2400.0, 0.0, 40.0, 74.0), (620.0, 960.0), MON, 16.0);
        assert_eq!(x, 2400 + 20 - 310);
        assert_eq!(y, 78);
    }

    #[test]
    fn stays_on_screen_at_the_right_edge() {
        let (x, _) = position((2990.0, 0.0, 30.0, 74.0), (620.0, 960.0), MON, 16.0);
        assert_eq!(x, 3024 - 620 - 16);
    }

    #[test]
    fn stays_on_screen_at_the_left_edge() {
        let (x, _) = position((0.0, 0.0, 30.0, 74.0), (620.0, 960.0), MON, 16.0);
        assert_eq!(x, 16);
    }

    #[test]
    fn works_on_a_second_monitor_to_the_left() {
        let mon = (-2560.0, 0.0, 2560.0, 1440.0);
        let (x, y) = position((-400.0, 0.0, 40.0, 50.0), (620.0, 960.0), mon, 16.0);
        assert!(x >= -2560 + 16 && x + 620 <= -16 + 1, "x={x}");
        assert_eq!(y, 54);
    }

    #[test]
    fn a_window_taller_than_the_screen_is_pinned_to_the_top_margin() {
        let (_, y) = position((100.0, 0.0, 30.0, 50.0), (620.0, 2000.0), (0.0, 0.0, 1440.0, 900.0), 16.0);
        assert_eq!(y, 16);
    }

    #[test]
    fn only_known_actions_are_accepted() {
        for ok in ["toggle", "skip", "break", "open", "settings", "dashboard", "redo", "close", "like", "music", "quit"] {
            assert!(valid_action(ok));
        }
        for bad in ["", "reset", "rm", "break;", "Break", "toggle;", "Quit", "open ", "redo cycle"] {
            assert!(!valid_action(bad), "{bad:?}");
        }
    }

    #[test]
    fn the_click_that_closed_the_popover_does_not_reopen_it() {
        let now = Instant::now();
        assert!(is_closing_click(Some(now), now + Duration::from_millis(100)));
        assert!(!is_closing_click(Some(now), now + Duration::from_millis(600)));
        assert!(!is_closing_click(None, now));
    }
}
