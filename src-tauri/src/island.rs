//! The "island": a small black pill that hugs the camera notch of M-series MacBooks
//! (14"/16" Pro, 15" Air and newer) and shows the timer. It grows on hover. Macs do not have
//! a Dynamic Island (that is an iPhone feature); this is the Mac equivalent built around the notch.
//!
//! Modes: `off`; `notch` (only on a display that has a notch); `always` (also a floating pill
//! under the menu bar on Macs without a notch).

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "island";
/// Logical points: wide enough for the notch (about 190 pt) plus a readable wing on each side.
pub const COLLAPSED: (f64, f64) = (340.0, 38.0);
/// The window is created once at the largest size and never resized: the notch shape you see is drawn
/// by the page and animates smoothly (resizing a native window snaps).
pub const WINDOW_SIZE: (f64, f64) = (440.0, 360.0);
/// How often the cursor is looked at, and how long it must stay over / away before the island reacts
/// (so passing by does not open it, and a small wobble does not close it).
pub const POLL_MS: u64 = 40;
pub const EXPAND_DELAY_MS: u64 = 90;
pub const COLLAPSE_DELAY_MS: u64 = 220;
/// Extra reach around the shape, in points: a little generous around the camera, a little forgiving
/// around the open notch.
pub const HOT_MARGIN_PT: f64 = 10.0;
pub const OPEN_MARGIN_PT: f64 = 14.0;
pub const EXPANDED: (f64, f64) = (440.0, 204.0);
/// Taller when a "now playing" row (title, pause button, progress bar and times) is shown.
pub const EXPANDED_MUSIC: (f64, f64) = (440.0, 296.0);
/// Notch Macs have a menu bar of 32 pt or more; other Macs use about 24 pt.
const NOTCH_MENU_BAR_PT: f64 = 30.0;
const MAX_STATE_BYTES: usize = 4000;
/// The island fades out for this long before its window is removed (the page's fade is a little shorter).
pub const HIDE_FADE_MS: u64 = 320;

/// The menu-bar icon is hidden only when the user asked for it AND the notch island is really on screen:
/// otherwise (island off, no notch display, floating pill) it stays, so the app is never left without a way in.
pub fn tray_should_show(hide_when_notch: bool, shape: Option<Shape>) -> bool {
    !(hide_when_notch && shape == Some(Shape::Notch))
}

fn apply_tray(app: &AppHandle, shape: Option<Shape>) {
    let hide = app.state::<IslandState>().hide_tray.load(Ordering::SeqCst);
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_visible(tray_should_show(hide, shape));
    }
}

/// The setting changed: store it and apply it to the current island at once.
pub fn set_hide_tray(app: &AppHandle, hide: bool) {
    let state = app.state::<IslandState>();
    state.hide_tray.store(hide, Ordering::SeqCst);
    let shape = state.shape.lock().ok().and_then(|s| *s);
    apply_tray(app, shape);
}

/// A delayed removal only goes ahead if nothing asked for the island again in the meantime.
pub fn removal_still_wanted(scheduled_gen: u64, current_gen: u64) -> bool {
    scheduled_gen == current_gen
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Off,
    Notch,
    Always,
}

impl Mode {
    pub fn parse(s: &str) -> Result<Mode, String> {
        match s {
            "off" => Ok(Mode::Off),
            "notch" => Ok(Mode::Notch),
            "always" => Ok(Mode::Always),
            _ => Err("invalid island mode".into()),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Shape {
    /// Merges with the notch: flat top, rounded bottom.
    Notch,
    /// Free floating pill under the menu bar.
    Float,
}

impl Shape {
    fn as_str(self) -> &'static str {
        match self {
            Shape::Notch => "notch",
            Shape::Float => "float",
        }
    }
}

/// A notch display is a built-in display whose menu bar is taller than a classic one.
pub fn looks_like_notch(builtin: bool, menu_bar_pt: f64) -> bool {
    builtin && menu_bar_pt >= NOTCH_MENU_BAR_PT
}

/// Sizes in points (width, height) of the displays macOS itself says have a camera housing
/// (`NSScreen.safeAreaInsets.top > 0`). Empty on other systems or older macOS.
#[cfg(target_os = "macos")]
fn os_notch_screens() -> Vec<(f64, f64)> {
    use objc2::runtime::AnyObject;
    use objc2_foundation::{NSEdgeInsets, NSRect};
    let mut out = Vec::new();
    // SAFETY: read-only AppKit calls on NSScreen; every pointer is checked before use and
    // `safeAreaInsets` is only called when the screen responds to it (macOS 12+).
    unsafe {
        let screens: *mut AnyObject = objc2::msg_send![objc2::class!(NSScreen), screens];
        if screens.is_null() {
            return out;
        }
        let count: usize = objc2::msg_send![screens, count];
        for i in 0..count.min(16) {
            let screen: *mut AnyObject = objc2::msg_send![screens, objectAtIndex: i];
            if screen.is_null() {
                continue;
            }
            let responds: bool = objc2::msg_send![screen, respondsToSelector: objc2::sel!(safeAreaInsets)];
            if !responds {
                continue;
            }
            let insets: NSEdgeInsets = objc2::msg_send![screen, safeAreaInsets];
            if insets.top > 0.0 {
                let frame: NSRect = objc2::msg_send![screen, frame];
                out.push((frame.size.width, frame.size.height));
            }
        }
    }
    out
}

#[cfg(not(target_os = "macos"))]
fn os_notch_screens() -> Vec<(f64, f64)> {
    Vec::new()
}

/// True when a monitor of this pixel size (at this scale) is one of the displays macOS says has a notch.
pub fn matches_notch_screen(notch_sizes_pt: &[(f64, f64)], width_px: u32, height_px: u32, scale: f64) -> bool {
    if scale <= 0.0 {
        return false;
    }
    let (w, h) = (f64::from(width_px) / scale, f64::from(height_px) / scale);
    notch_sizes_pt.iter().any(|(nw, nh)| (nw - w).abs() <= 1.5 && (nh - h).abs() <= 1.5)
}

#[derive(Debug, PartialEq, Eq)]
pub struct Geometry {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
}

/// Centred horizontally on the monitor. Notch: flush with the very top. Float: a little below the menu bar.
pub fn geometry(mon_x: i32, mon_y: i32, mon_w: u32, scale: f64, size_pt: (f64, f64), shape: Shape, menu_bar_px: i32) -> Geometry {
    let w = (size_pt.0 * scale).round() as u32;
    let h = (size_pt.1 * scale).round() as u32;
    let x = mon_x + (mon_w as i32 - w as i32) / 2;
    let y = match shape {
        Shape::Notch => mon_y,
        Shape::Float => mon_y + menu_bar_px + (6.0 * scale).round() as i32,
    };
    Geometry { x, y, w, h }
}

/// Is the cursor (physical pixels) inside the rectangle, grown by `margin_px` on every side?
pub fn zone_contains(g: &Geometry, cx: f64, cy: f64, margin_px: f64) -> bool {
    cx >= f64::from(g.x) - margin_px
        && cx <= f64::from(g.x) + f64::from(g.w) + margin_px
        && cy >= f64::from(g.y) - margin_px
        && cy <= f64::from(g.y) + f64::from(g.h) + margin_px
}

/// The island opens when the cursor has stayed over the camera zone, and closes when it has stayed
/// away from the open notch: `held_ms` is how long `over` has had its current value.
pub fn decide(expanded: bool, over: bool, held_ms: u64) -> Option<bool> {
    if !expanded && over && held_ms >= EXPAND_DELAY_MS {
        Some(true)
    } else if expanded && !over && held_ms >= COLLAPSE_DELAY_MS {
        Some(false)
    } else {
        None
    }
}

/// True when the last summary sent by the app says the timer is paused.
pub fn is_paused(state_json: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(state_json)
        .ok()
        .and_then(|v| v.get("status").and_then(|s| s.as_str()).map(|s| s == "paused"))
        .unwrap_or(false)
}

/// The open height the page measured (goal line, music row, wrapped buttons), kept within the
/// smallest open shape and the window. None for a value that is not a number.
pub fn fit_expanded_height(requested: f64) -> Option<f64> {
    requested.is_finite().then(|| requested.clamp(EXPANDED.1, WINDOW_SIZE.1))
}

/// The open shape the cursor check uses: the height the page reported, or, before it has
/// reported one, the default for with / without a music row.
pub fn expanded_size(music: bool, fitted: f64) -> (f64, f64) {
    if fitted >= EXPANDED.1 {
        (EXPANDED.0, fitted.min(WINDOW_SIZE.1))
    } else if music {
        EXPANDED_MUSIC
    } else {
        EXPANDED
    }
}

/// The page measured its open panel: the cursor zone follows that height, so hovering the
/// bottom row never counts as leaving the notch.
pub fn set_fitted_height(app: &AppHandle, requested: f64) -> Result<f64, String> {
    let h = fit_expanded_height(requested).ok_or("invalid island height")?;
    *app.state::<IslandState>().fitted_height.lock().map_err(|e| e.to_string())? = h;
    Ok(h)
}

/// True when the last summary says focus music is loaded (the island then needs room for its row).
pub fn has_music(state_json: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(state_json)
        .ok()
        .and_then(|v| v.get("music").map(|m| m.is_object()))
        .unwrap_or(false)
}

/// Only these ids may be sent from the island to the timer.
/// ("settings" also brings the main window to the front, see `action`.)
pub fn valid_action(id: &str) -> bool {
    matches!(id, "toggle" | "skip" | "break" | "music" | "settings")
}

pub fn valid_state(json: &str) -> bool {
    json.len() <= MAX_STATE_BYTES && serde_json::from_str::<serde_json::Value>(json).map(|v| v.is_object()).unwrap_or(false)
}

#[derive(Default)]
pub struct IslandState {
    /// Where the island is (for the cursor check), None while there is no island.
    pub target: Mutex<Option<Target>>,
    /// The cursor-watching thread is started once.
    pub watching: AtomicBool,
    pub mode: Mutex<Option<Mode>>,
    pub shape: Mutex<Option<Shape>>,
    pub expanded: Mutex<bool>,
    pub last_state: Mutex<Option<String>>,
    /// Bumped whenever the island is wanted or removed; a pending fade-out removal checks it.
    pub gen: AtomicU64,
    /// Setting: hide the menu-bar icon while the notch island is showing.
    pub hide_tray: AtomicBool,
    /// Open height (points) the page last measured; 0 until it has reported one.
    pub fitted_height: Mutex<f64>,
}

#[derive(Clone, Copy)]
pub struct Target {
    shape: Shape,
    x: i32,
    y: i32,
    w: u32,
    scale: f64,
    menu_bar_px: i32,
}

fn find_target(app: &AppHandle, mode: Mode) -> Option<Target> {
    let monitors = app.available_monitors().ok()?;
    let mut best_float: Option<Target> = None;
    let primary_pos = app.primary_monitor().ok().flatten().map(|m| (m.position().x, m.position().y));
    let os_notch = os_notch_screens();
    for m in &monitors {
        let scale = m.scale_factor();
        let menu_bar_px = (m.work_area().position.y - m.position().y).max(0);
        let builtin = m.name().map(|n| n.contains("Built-in")).unwrap_or(false);
        let t = |shape| Target { shape, x: m.position().x, y: m.position().y, w: m.size().width, scale, menu_bar_px };
        // macOS's own answer first; the name and menu-bar guess only when it gives none
        // (older macOS, or a display name that is not "Built-in ...").
        let os_says = matches_notch_screen(&os_notch, m.size().width, m.size().height, scale);
        if os_says || looks_like_notch(builtin, f64::from(menu_bar_px) / scale) {
            return Some(t(Shape::Notch));
        }
        if Some((m.position().x, m.position().y)) == primary_pos || best_float.is_none() {
            best_float = Some(t(Shape::Float));
        }
    }
    if mode == Mode::Always { best_float } else { None }
}

/// Whether `configure` has to call `show()`. On macOS `show()` makes the window the key window, which
/// takes focus from whatever has it (the menu-bar popover closes itself on focus loss). `configure`
/// also runs from the 5 s heartbeat, so an island that is already on screen must not be shown again.
pub fn needs_show(already_visible: bool) -> bool {
    !already_visible
}

fn place(win: &tauri::WebviewWindow, t: &Target) {
    let g = geometry(t.x, t.y, t.w, t.scale, WINDOW_SIZE, t.shape, t.menu_bar_px);
    let _ = win.set_size(PhysicalSize::new(g.w, g.h));
    let _ = win.set_position(PhysicalPosition::new(g.x, g.y));
}

/// Creates, moves or removes the island. Returns "off" | "notch" | "float" | "unavailable".
pub fn configure(app: &AppHandle, mode: Mode) -> Result<&'static str, String> {
    let state = app.state::<IslandState>();
    *state.mode.lock().map_err(|e| e.to_string())? = Some(mode);

    let existing = app.get_webview_window(LABEL);
    let target = if mode == Mode::Off { None } else { find_target(app, mode) };

    let Some(target) = target else {
        let scheduled = state.gen.fetch_add(1, Ordering::SeqCst) + 1;
        apply_tray(app, None);
        if let Ok(mut t) = state.target.lock() {
            *t = None;
        }
        if let Ok(mut e) = state.expanded.lock() {
            *e = false;
        }
        if let Some(w) = existing {
            // Fade out first, then remove: a vanishing pill pops; a fading one does not.
            let _ = app.emit_to(LABEL, "island-fade", false);
            let handle = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(HIDE_FADE_MS));
                let now = handle.state::<IslandState>().gen.load(Ordering::SeqCst);
                if removal_still_wanted(scheduled, now) {
                    if let Some(w) = handle.get_webview_window(LABEL) {
                        let _ = w.destroy();
                    }
                    if let Ok(mut sh) = handle.state::<IslandState>().shape.lock() {
                        *sh = None;
                    }
                }
            });
            drop(w);
            return Ok(if mode == Mode::Off { "off" } else { "unavailable" });
        }
        *state.shape.lock().map_err(|e| e.to_string())? = None;
        return Ok(if mode == Mode::Off { "off" } else { "unavailable" });
    };
    // Wanted again: cancel any pending fade-out removal.
    state.gen.fetch_add(1, Ordering::SeqCst);

    let current_shape = *state.shape.lock().map_err(|e| e.to_string())?;
    // A shape change needs a fresh page (different corners), so recreate.
    if let Some(w) = &existing {
        if current_shape != Some(target.shape) {
            let _ = w.destroy();
        }
    }
    let existing = app.get_webview_window(LABEL);
    let mut created = false;
    let win = match existing {
        Some(w) => w,
        None => {
            created = true;
            let url = format!("island.html?shape={}", target.shape.as_str());
            let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App(url.into()))
                .title("FocusFlow Island")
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
                .focused(false)
                .visible(false)
                .build()
                .map_err(|e| e.to_string())?;
            if target.shape == Shape::Notch {
                crate::level::set(&w, crate::level::MAIN_MENU);
            }
            w
        }
    };
    place(&win, &target);
    if let Ok(mut t) = state.target.lock() {
        *t = Some(target);
    }
    // Collapsed, the window lets every click through; it takes the mouse only while it is open.
    let expanded = state.expanded.lock().map(|e| *e).unwrap_or(false);
    let _ = win.set_ignore_cursor_events(!expanded);
    start_watching(app);
    if needs_show(win.is_visible().unwrap_or(false)) {
        let _ = win.show();
    }
    if created {
        crate::player::append_log_file("island.log", &format!("{} created shape={}\n", crate::player::now_secs(), target.shape.as_str()));
    }
    // Fade back in if it was on its way out.
    let _ = app.emit_to(LABEL, "island-fade", true);
    *state.shape.lock().map_err(|e| e.to_string())? = Some(target.shape);
    apply_tray(app, Some(target.shape));

    // Newly created pages ask for the current state themselves; this covers an existing page.
    if let Some(json) = state.last_state.lock().ok().and_then(|g| g.clone()) {
        let _ = app.emit_to(LABEL, "island-state", json);
    }
    Ok(target.shape.as_str())
}

/// Opens or closes the island (the page animates the shape), and gives the window the mouse only while open.
fn set_expanded_flag(app: &AppHandle, expanded: bool) {
    let state = app.state::<IslandState>();
    if let Ok(mut e) = state.expanded.lock() {
        if *e == expanded {
            return;
        }
        *e = expanded;
    }
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.set_ignore_cursor_events(!expanded);
    }
    let _ = app.emit_to(LABEL, "island-expanded", expanded);
    crate::player::append_log_file("island.log", &format!("{} {}\n", crate::player::now_secs(), if expanded { "open" } else { "close" }));
}

pub fn is_expanded(app: &AppHandle) -> bool {
    app.state::<IslandState>().expanded.lock().map(|e| *e).unwrap_or(false)
}

/// Watches the real cursor: over the camera zone opens the island, away from the open notch closes it.
/// (The window ignores the mouse while closed, so the page cannot do this itself; and clicking
/// anywhere else means the cursor is elsewhere, so that closes it too.)
fn start_watching(app: &AppHandle) {
    let state = app.state::<IslandState>();
    if state.watching.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let mut last_over = false;
        let mut since = Instant::now();
        loop {
            std::thread::sleep(Duration::from_millis(POLL_MS));
            let state = app.state::<IslandState>();
            let target = state.target.lock().ok().and_then(|t| *t);
            let Some(target) = target else {
                last_over = false;
                continue;
            };
            let Ok(cursor) = app.cursor_position() else { continue };
            let expanded = state.expanded.lock().map(|e| *e).unwrap_or(false);
            let music = state.last_state.lock().ok().and_then(|g| g.as_deref().map(has_music)).unwrap_or(false);
            let fitted = state.fitted_height.lock().map(|h| *h).unwrap_or(0.0);
            let size = if expanded { expanded_size(music, fitted) } else { COLLAPSED };
            let margin = if expanded { OPEN_MARGIN_PT } else { HOT_MARGIN_PT } * target.scale;
            let g = geometry(target.x, target.y, target.w, target.scale, size, target.shape, target.menu_bar_px);
            let over = zone_contains(&g, cursor.x, cursor.y, margin);
            if over != last_over {
                last_over = over;
                since = Instant::now();
            }
            if let Some(open) = decide(expanded, over, since.elapsed().as_millis() as u64) {
                set_expanded_flag(&app, open);
                since = Instant::now();
            }
        }
    });
}

/// Heartbeat hook: follow display changes (plugging in a monitor, closing the lid).
pub fn resync(app: &AppHandle) {
    let mode = app.state::<IslandState>().mode.lock().ok().and_then(|m| *m);
    if let Some(mode) = mode {
        if mode != Mode::Off {
            let _ = configure(app, mode);
        }
    }
}

pub fn update(app: &AppHandle, json: String) -> Result<(), String> {
    if !valid_state(&json) {
        return Err("invalid island state".into());
    }
    let state = app.state::<IslandState>();
    *state.last_state.lock().map_err(|e| e.to_string())? = Some(json.clone());
    // The home-screen widgets show the same summary (written only when something they show changed).
    crate::widget::publish(app, &json);
    // The island and the menu-bar popover show the same summary.
    let _ = app.emit_to(LABEL, "island-state", json.clone());
    let _ = app.emit_to(crate::popover::LABEL, "island-state", json);
    // (A music row appearing or going away needs no window change: the page resizes its shape.)
    Ok(())
}

/// The newest summary, for windows that were created after it was sent.
pub fn last_state(app: &AppHandle) -> Option<String> {
    app.state::<IslandState>().last_state.lock().ok().and_then(|g| g.clone())
}

pub fn action(app: &AppHandle, id: &str) -> Result<(), String> {
    if !valid_action(id) {
        return Err("invalid island action".into());
    }
    // The menu-bar icon may be hidden: this button is then the way to the app's settings.
    if id == "settings" {
        crate::desktop::show_main(app);
    }
    app.emit_to("main", "tray-action", id.to_string()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn geo() -> Geometry {
        // 14" MacBook Pro, collapsed island: 680x76 px, flush with the top, centred on 3024 px.
        geometry(0, 0, 3024, 2.0, COLLAPSED, Shape::Notch, 74)
    }

    #[test]
    fn the_camera_zone_reaches_a_little_beyond_the_collapsed_island() {
        let g = geo();
        let m = HOT_MARGIN_PT * 2.0;
        assert!(zone_contains(&g, 1512.0, 0.0, m), "right at the camera, top edge of the screen");
        assert!(zone_contains(&g, f64::from(g.x) - 15.0, 40.0, m), "just left of the pill");
        assert!(!zone_contains(&g, f64::from(g.x) - 25.0, 40.0, m), "further away is not over it");
        assert!(!zone_contains(&g, 1512.0, f64::from(g.h) + 30.0, m), "well below it");
    }

    #[test]
    fn the_open_zone_follows_the_height_the_page_measured() {
        assert_eq!(expanded_size(false, 0.0), EXPANDED, "no report yet: default");
        assert_eq!(expanded_size(true, 0.0), EXPANDED_MUSIC, "no report yet, music: default with music");
        assert_eq!(expanded_size(false, 228.0), (440.0, 228.0), "a goal line makes it taller");
        assert_eq!(expanded_size(true, 323.0), (440.0, 323.0));
        assert_eq!(expanded_size(true, 9999.0), (440.0, WINDOW_SIZE.1), "never taller than the window");
    }

    #[test]
    fn a_reported_height_is_kept_within_the_window_and_must_be_a_number() {
        assert_eq!(fit_expanded_height(228.0), Some(228.0));
        assert_eq!(fit_expanded_height(10.0), Some(EXPANDED.1), "never smaller than the default open shape");
        assert_eq!(fit_expanded_height(5000.0), Some(WINDOW_SIZE.1));
        assert_eq!(fit_expanded_height(f64::NAN), None);
        assert_eq!(fit_expanded_height(f64::INFINITY), None);
    }

    #[test]
    fn a_visible_island_is_not_shown_again_so_it_never_steals_focus_from_the_popover() {
        assert!(!needs_show(true), "the heartbeat re-configures every 5 s: no show() when already on screen");
        assert!(needs_show(false), "a new or hidden island must be shown");
    }

    #[test]
    fn the_island_opens_after_a_short_dwell_and_not_when_the_cursor_just_passes() {
        assert_eq!(decide(false, true, 0), None);
        assert_eq!(decide(false, true, EXPAND_DELAY_MS - 1), None);
        assert_eq!(decide(false, true, EXPAND_DELAY_MS), Some(true));
        assert_eq!(decide(false, false, 10_000), None, "away from a closed island: nothing happens");
    }

    #[test]
    fn the_island_closes_when_the_cursor_stays_outside_the_open_notch() {
        assert_eq!(decide(true, false, 0), None);
        assert_eq!(decide(true, false, COLLAPSE_DELAY_MS - 1), None, "a wobble does not close it");
        assert_eq!(decide(true, false, COLLAPSE_DELAY_MS), Some(false));
        assert_eq!(decide(true, true, 10_000), None, "while hovering it stays open");
    }

    #[test]
    fn the_open_notch_zone_is_the_open_size_so_moving_down_into_it_keeps_it_open() {
        let open = geometry(0, 0, 3024, 2.0, EXPANDED, Shape::Notch, 74);
        let m = OPEN_MARGIN_PT * 2.0;
        assert!(zone_contains(&open, 1512.0, f64::from(open.h) - 10.0, m), "on the Pause button area");
        assert!(!zone_contains(&open, 1512.0, f64::from(open.h) + 40.0, m), "below the notch it closes");
        assert!(WINDOW_SIZE.0 >= EXPANDED_MUSIC.0 && WINDOW_SIZE.1 >= EXPANDED_MUSIC.1, "the fixed window holds the biggest shape");
    }

    #[test]
    fn a_pending_removal_is_cancelled_when_the_island_is_wanted_again() {
        assert!(removal_still_wanted(4, 4));
        assert!(!removal_still_wanted(4, 5));
        assert!(HIDE_FADE_MS >= 200 && HIDE_FADE_MS <= 600, "long enough to see, short enough to feel instant");
    }

    #[test]
    fn the_music_row_needs_a_taller_island() {
        assert!(has_music(r#"{"music":{"state":"playing","title":"Rain"}}"#));
        assert!(!has_music(r#"{"music":null}"#));
        assert!(!has_music(r#"{"status":"idle"}"#));
        assert!(!has_music("not json"));
        assert!(EXPANDED_MUSIC.1 > EXPANDED.1 && EXPANDED_MUSIC.0 == EXPANDED.0);
    }

    #[test]
    fn the_menu_bar_icon_is_hidden_only_for_a_notch_island_the_user_asked_for() {
        assert!(!tray_should_show(true, Some(Shape::Notch)));
        assert!(tray_should_show(false, Some(Shape::Notch)), "setting off: icon stays");
        assert!(tray_should_show(true, Some(Shape::Float)), "floating pill: icon stays");
        assert!(tray_should_show(true, None), "no island on screen: never leave the app without an icon");
    }

    #[test]
    fn settings_is_an_allowed_island_action() {
        assert!(valid_action("settings"));
        assert!(!valid_action("settings;x") && !valid_action("Settings"));
    }

    #[test]
    fn break_is_an_allowed_island_action() {
        assert!(valid_action("break"));
        assert!(!valid_action("Break") && !valid_action("break;x") && !valid_action("breaks"));
    }

    #[test]
    fn music_is_an_allowed_island_action() {
        assert!(valid_action("music") && valid_action("toggle") && valid_action("skip"));
        assert!(!valid_action("quit") && !valid_action("music;x"));
    }

    #[test]
    fn parses_only_known_modes() {
        assert_eq!(Mode::parse("off"), Ok(Mode::Off));
        assert_eq!(Mode::parse("notch"), Ok(Mode::Notch));
        assert_eq!(Mode::parse("always"), Ok(Mode::Always));
        for bad in ["", "ON", "notch ", "x"] {
            assert!(Mode::parse(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn notch_needs_a_builtin_display_with_a_tall_menu_bar() {
        assert!(looks_like_notch(true, 37.0)); // 14" / 16" MacBook Pro
        assert!(looks_like_notch(true, 32.0)); // MacBook Air with notch
        assert!(!looks_like_notch(true, 24.0)); // classic menu bar (Intel, older Macs)
        assert!(!looks_like_notch(true, 0.0)); // auto-hidden menu bar: do not guess
        assert!(!looks_like_notch(false, 37.0)); // external display
    }

    #[test]
    fn a_display_the_os_reports_as_notched_is_matched_by_its_size() {
        let notched = [(1512.0, 982.0)]; // 14" MacBook Pro, default scaled mode
        assert!(matches_notch_screen(&notched, 3024, 1964, 2.0));
        assert!(matches_notch_screen(&notched, 3024, 1965, 2.0)); // off by half a point
        assert!(!matches_notch_screen(&notched, 2560, 1440, 1.0)); // an external display
        assert!(!matches_notch_screen(&[], 3024, 1964, 2.0)); // OS reports no notch
        assert!(!matches_notch_screen(&notched, 3024, 1964, 0.0)); // bad scale never panics
    }

    #[test]
    fn notch_island_is_centred_and_flush_with_the_top() {
        // 14" MacBook Pro: 3024 px wide at 2x.
        let g = geometry(0, 0, 3024, 2.0, COLLAPSED, Shape::Notch, 74);
        assert_eq!((g.w, g.h), (680, 76));
        assert_eq!(g.x, (3024 - 680) / 2);
        assert_eq!(g.y, 0);
    }

    #[test]
    fn floating_island_sits_below_the_menu_bar() {
        let g = geometry(0, 0, 2880, 2.0, COLLAPSED, Shape::Float, 48);
        assert_eq!(g.y, 48 + 12);
        assert_eq!(g.x, (2880 - 680) / 2);
    }

    #[test]
    fn works_on_a_monitor_left_of_the_primary_one() {
        let g = geometry(-1920, 0, 1920, 1.0, EXPANDED, Shape::Float, 25);
        assert_eq!(g.x, -1920 + (1920 - 440) / 2);
    }

    #[test]
    fn expanding_keeps_the_island_centred() {
        let a = geometry(0, 0, 3024, 2.0, COLLAPSED, Shape::Notch, 74);
        let b = geometry(0, 0, 3024, 2.0, EXPANDED, Shape::Notch, 74);
        assert_eq!(a.x + a.w as i32 / 2, b.x + b.w as i32 / 2);
        assert!(b.h > a.h && b.w > a.w);
    }

    #[test]
    fn detects_a_paused_timer_from_the_summary() {
        assert!(is_paused(r#"{"kind":"focus","status":"paused","remainingMs":1333000}"#));
        for not in [r#"{"status":"running"}"#, r#"{"status":"idle"}"#, r#"{"status":5}"#, r#"{}"#, "not json", ""] {
            assert!(!is_paused(not), "{not:?}");
        }
    }

    #[test]
    fn only_toggle_and_skip_can_be_triggered_from_the_island() {
        assert!(valid_action("toggle"));
        assert!(valid_action("skip"));
        for bad in ["", "quit", "open", "reset", "toggle;"] {
            assert!(!valid_action(bad), "{bad:?}");
        }
    }

    #[test]
    fn island_state_must_be_a_small_json_object() {
        assert!(valid_state(r#"{"kind":"focus"}"#));
        assert!(!valid_state("[1,2]"));
        assert!(!valid_state("not json"));
        assert!(!valid_state(&format!("{{\"x\":\"{}\"}}", "a".repeat(5000))));
    }
}
