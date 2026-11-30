//! Full-screen break overlay: one borderless always-on-top window on EVERY monitor
//! (built-in and external). While a break is on screen the set of windows is re-checked
//! every couple of seconds, so a display plugged in mid-break is covered too, and a
//! removed one is cleaned up.

use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

pub const PREFIX: &str = "overlay-";
/// The languages the app speaks; anything else in an overlay request becomes English.
const LANGS: &[&str] = &["en", "ru", "uz"];
const THEMES: &[&str] = &["aurora", "ocean", "forest", "sunset", "rose", "graphite"];

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayRequest {
    pub kind: String,
    pub ends_at: i64,
    pub allow_skip: bool,
    pub next_label: String,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default)]
    pub block_goal: String,
    #[serde(default)]
    pub cycle_goal: String,
    /// For kind "quote": which quote to show (the page has the library) and whether it is liked.
    #[serde(default)]
    pub quote_id: String,
    /// "en" | "ru" | "uz": the language of the overlay's text (anything else becomes "en").
    #[serde(default)]
    pub lang: String,
    #[serde(default)]
    pub liked: bool,
}

fn default_theme() -> String {
    "aurora".into()
}

/// The break currently on screen (None when no overlay should exist).
#[derive(Default)]
pub struct OverlayState(pub Mutex<Option<OverlayRequest>>);

/// Percent-encodes everything except letters/digits/`-_.~` (UTF-8 aware), at most `max_chars` characters.
pub fn encode_component(s: &str, max_chars: usize) -> String {
    let mut out = String::new();
    for c in s.chars().filter(|c| !c.is_control()).take(max_chars) {
        if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '~') {
            out.push(c);
        } else {
            let mut buf = [0u8; 4];
            for b in c.encode_utf8(&mut buf).bytes() {
                out.push_str(&format!("%{b:02X}"));
            }
        }
    }
    out
}

/// A quote id like `q012`.
pub fn valid_quote_id(id: &str) -> bool {
    id.len() >= 4 && id.len() <= 6 && id.starts_with('q') && id[1..].chars().all(|c| c.is_ascii_digit())
}

/// Only known values reach the URL, nothing user-controlled is interpolated raw.
pub fn build_url(req: &OverlayRequest) -> Result<String, String> {
    let kind = match req.kind.as_str() {
        "shortBreak" | "longBreak" | "quote" => req.kind.as_str(),
        _ => return Err("invalid overlay kind".into()),
    };
    if kind == "quote" && !valid_quote_id(&req.quote_id) {
        return Err("invalid quote id".into());
    }
    if req.ends_at <= 0 {
        return Err("invalid end time".into());
    }
    let theme = if THEMES.contains(&req.theme.as_str()) { req.theme.as_str() } else { "aurora" };
    let label: String = req
        .next_label
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == ' ')
        .take(40)
        .collect::<String>()
        .replace(' ', "%20");
    let lang = if LANGS.contains(&req.lang.as_str()) { req.lang.as_str() } else { "en" };
    let quote = if kind == "quote" { format!("&quote={}&liked={}", req.quote_id, if req.liked { 1 } else { 0 }) } else { String::new() };
    Ok(format!(
        "overlay.html?kind={kind}&endsAt={}&skip={}&theme={theme}&lang={lang}&next={label}&goal={}&cycle={}{quote}",
        req.ends_at,
        if req.allow_skip { 1 } else { 0 },
        encode_component(&req.block_goal, 80),
        encode_component(&req.cycle_goal, 80),
    ))
}

/// The part of an overlay URL after the `?` (what the page reads as its parameters).
pub fn query_of(url: &str) -> &str {
    url.split_once('?').map(|(_, q)| q).unwrap_or("")
}

/// The quote screen replaces a break screen that is already up (same windows, new content), so the
/// desktop never shows through between them. Only when every existing window still has a monitor.
pub fn can_swap_in_place(existing: &[String], monitor_count: usize, kind: &str) -> bool {
    kind == "quote"
        && !existing.is_empty()
        && existing.iter().all(|l| l.strip_prefix(PREFIX).and_then(|n| n.parse::<usize>().ok()).map(|i| i < monitor_count).unwrap_or(false))
}

pub fn label(index: usize) -> String {
    format!("{PREFIX}{index}")
}

#[derive(Debug, PartialEq, Eq)]
pub struct Plan {
    /// Monitor indexes that have no overlay window yet.
    pub create: Vec<usize>,
    /// Labels of windows with no monitor any more (or a malformed label).
    pub close: Vec<String>,
}

/// Pure planning step (unit tested): which windows to create and which to remove.
pub fn plan(monitor_count: usize, existing: &[String]) -> Plan {
    let mut have = vec![false; monitor_count];
    let mut close = Vec::new();
    for l in existing {
        match l.strip_prefix(PREFIX).and_then(|n| n.parse::<usize>().ok()) {
            Some(i) if i < monitor_count => have[i] = true,
            _ => close.push(l.clone()),
        }
    }
    let create = have.iter().enumerate().filter(|(_, h)| !**h).map(|(i, _)| i).collect();
    Plan { create, close }
}

fn overlay_labels(app: &AppHandle) -> Vec<String> {
    app.webview_windows().keys().filter(|l| l.starts_with(PREFIX)).cloned().collect()
}

/// Makes the windows match the monitors. Safe to call repeatedly.
pub fn sync(app: &AppHandle, req: &OverlayRequest) -> Result<(), String> {
    let url = build_url(req)?;
    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    if monitors.is_empty() {
        return Err("no monitors".into());
    }
    let existing = overlay_labels(app);
    let p = plan(monitors.len(), &existing);

    for l in &p.close {
        if let Some(w) = app.get_webview_window(l) {
            let _ = w.destroy();
        }
    }
    for &i in &p.create {
        // Created hidden, placed in physical pixels (correct with mixed Retina / non-Retina
        // displays and negative coordinates), then shown.
        let win = WebviewWindowBuilder::new(app, label(i), WebviewUrl::App(url.clone().into()))
            .title("FocusFlow Break")
            .decorations(false)
            .resizable(false)
            .minimizable(false)
            .closable(req.allow_skip || req.kind == "quote")
            .always_on_top(true)
            .skip_taskbar(true)
            .visible_on_all_workspaces(true)
            // The page's own dark colour, so an unpainted window is never white or see-through.
            .background_color(tauri::window::Color(11, 11, 20, 255))
            .visible(false)
            .build()
            .map_err(|e| e.to_string())?;
        crate::level::set_no_animation(&win);
        // Above the menu bar and the Dock, on every desktop and over full-screen apps.
        // Set BEFORE placing, so the window may cover the menu bar area.
        crate::level::set(&win, crate::level::OVERLAY);
        crate::level::set_behavior(&win, crate::level::OVERLAY_BEHAVIOR);
        place(&win, &monitors[i]);
        let _ = win.show();
        if i == 0 {
            let _ = win.set_focus();
        }
    }
    // Existing windows: follow resolution / arrangement changes.
    for (i, m) in monitors.iter().enumerate() {
        if p.create.contains(&i) {
            continue;
        }
        if let Some(w) = app.get_webview_window(&label(i)) {
            place(&w, m);
        }
    }
    // A break (not the quote screen) also takes away the ways of leaving it: menu bar, Dock,
    // Cmd+Tab. Force Quit and log out stay available. The "Skip" button is the way out.
    if req.kind != "quote" {
        crate::level::set_presentation(app, crate::level::BREAK_LOCK);
    }
    Ok(())
}

fn place(win: &tauri::WebviewWindow, m: &tauri::Monitor) {
    let pos = m.position();
    let size = m.size();
    let _ = win.set_position(PhysicalPosition::new(pos.x, pos.y));
    let _ = win.set_size(PhysicalSize::new(size.width, size.height));
}

pub fn show(app: &AppHandle, req: &OverlayRequest) -> Result<(), String> {
    let url = build_url(req)?; // validate before touching any window
    let existing = overlay_labels(app);
    let monitors = app.available_monitors().map(|m| m.len()).unwrap_or(0);
    if can_swap_in_place(&existing, monitors, &req.kind) {
        if let Some(state) = app.try_state::<OverlayState>() {
            *state.0.lock().map_err(|e| e.to_string())? = Some(req.clone());
        }
        for l in &existing {
            let _ = app.emit_to(l.as_str(), "overlay-update", format!("?{}", query_of(&url)));
        }
        // The quote screen is not locked: give back the menu bar, Dock and app switching.
        crate::level::set_presentation(app, 0);
        let result = sync(app, req);
        if let Some(w) = app.get_webview_window(&label(0)) {
            let _ = w.set_focus();
        }
        return result;
    }
    destroy_all(app);
    if let Some(state) = app.try_state::<OverlayState>() {
        *state.0.lock().map_err(|e| e.to_string())? = Some(req.clone());
    }
    sync(app, req)
}

/// Heartbeat hook: keep the overlay covering whatever monitors exist right now.
pub fn resync_if_active(app: &AppHandle) {
    let req = app
        .try_state::<OverlayState>()
        .and_then(|s| s.0.lock().ok().and_then(|g| g.clone()));
    if let Some(req) = req {
        let _ = sync(app, &req);
    }
}

fn destroy_all(app: &AppHandle) {
    for l in overlay_labels(app) {
        if let Some(w) = app.get_webview_window(&l) {
            let _ = w.destroy();
        }
    }
}

pub fn hide(app: &AppHandle) {
    if let Some(state) = app.try_state::<OverlayState>() {
        if let Ok(mut g) = state.0.lock() {
            *g = None;
        }
    }
    destroy_all(app);
    // Give back the menu bar, Dock and app switching.
    crate::level::set_presentation(app, 0);
}

/// The quote screen's heart: the app toggles the like (the id is validated here).
pub fn request_quote_like(app: &AppHandle, id: &str) -> Result<(), String> {
    if !valid_quote_id(id) {
        return Err("invalid quote id".into());
    }
    app.emit_to("main", "tray-action", format!("like:{id}")).map_err(|e| e.to_string())
}

/// "Start focusing" on the quote screen: close it and start the next block.
pub fn request_start(app: &AppHandle) {
    hide(app);
    let _ = app.emit_to("main", "tray-action", "start".to_string());
}

/// The overlay's "Skip" button asks the main window to skip (the app decides if it is allowed).
pub fn request_skip(app: &AppHandle) {
    let _ = app.emit_to("main", "overlay-skip", ());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn req(kind: &str) -> OverlayRequest {
        OverlayRequest { kind: kind.into(), ends_at: 1_700_000_000_000, allow_skip: true, next_label: "Focus".into(), theme: "ocean".into(), block_goal: String::new(), cycle_goal: String::new(), quote_id: String::new(), lang: String::new(), liked: false }
    }

    #[test]
    fn builds_url_for_known_kinds() {
        let u = build_url(&req("shortBreak")).unwrap();
        assert_eq!(u, "overlay.html?kind=shortBreak&endsAt=1700000000000&skip=1&theme=ocean&lang=en&next=Focus&goal=&cycle=");
        assert!(build_url(&req("longBreak")).is_ok());
    }

    #[test]
    fn rejects_unknown_kind_and_bad_time() {
        assert!(build_url(&req("focus")).is_err());
        assert!(build_url(&req("x&evil=1")).is_err());
        let mut r = req("shortBreak");
        r.ends_at = 0;
        assert!(build_url(&r).is_err());
    }

    #[test]
    fn sanitises_label_and_theme_so_they_cannot_inject_params() {
        let mut r = req("shortBreak");
        r.next_label = "Focus&kind=x#<script>".into();
        r.theme = "ocean&skip=1".into();
        let u = build_url(&r).unwrap();
        assert!(!u.contains('<') && !u.contains('#'));
        assert_eq!(u.matches("kind=").count(), 1);
        assert_eq!(u.matches("skip=").count(), 1);
        assert!(u.contains("theme=aurora"), "unknown theme falls back: {u}");
        r.allow_skip = false;
        assert!(build_url(&r).unwrap().contains("skip=0"));
    }

    #[test]
    fn goals_are_percent_encoded_so_they_cannot_inject_parameters() {
        let mut r = req("shortBreak");
        r.block_goal = "DP & graphs=1#x".into();
        r.cycle_goal = "Грамматика".into();
        let u = build_url(&r).unwrap();
        assert!(u.contains("&goal=DP%20%26%20graphs%3D1%23x&"), "{u}");
        assert!(u.contains("&cycle=%D0%93%D1%80%D0%B0"), "{u}");
        assert_eq!(u.matches("goal=").count(), 1);
        assert!(!u.contains('#') && !u.contains(' '));
    }

    #[test]
    fn encoding_limits_length_and_drops_control_characters() {
        assert_eq!(encode_component(&"a".repeat(500), 80).len(), 80);
        assert_eq!(encode_component("a\nb\u{0}c", 80), "abc");
        assert_eq!(encode_component("文", 80), "%E6%96%87");
    }

    #[test]
    fn the_overlay_language_is_one_of_ours_or_english() {
        let mut r = req("shortBreak");
        for (given, want) in [("ru", "ru"), ("uz", "uz"), ("en", "en"), ("", "en"), ("de", "en"), ("RU", "en"), ("ru&x=1", "en")] {
            r.lang = given.into();
            let u = build_url(&r).unwrap();
            assert!(u.contains(&format!("&lang={want}&")), "{given} -> {u}");
        }
    }

    #[test]
    fn the_overlay_url_query_is_what_the_page_reads() {
        assert_eq!(query_of("overlay.html?kind=quote&endsAt=5"), "kind=quote&endsAt=5");
        assert_eq!(query_of("overlay.html"), "");
    }

    #[test]
    fn a_quote_replaces_a_break_in_place_only_when_it_safely_can() {
        let two = vec!["overlay-0".to_string(), "overlay-1".to_string()];
        assert!(can_swap_in_place(&two, 2, "quote"));
        assert!(can_swap_in_place(&two[..1], 2, "quote"));
        assert!(!can_swap_in_place(&[], 2, "quote"), "nothing to reuse");
        assert!(!can_swap_in_place(&two, 1, "quote"), "a window lost its monitor");
        assert!(!can_swap_in_place(&["overlay-x".to_string()], 2, "quote"), "malformed label");
        assert!(!can_swap_in_place(&two, 2, "shortBreak"), "breaks are always built fresh");
    }

    #[test]
    fn quote_screens_need_a_valid_quote_id() {
        let mut r = req("quote");
        assert!(build_url(&r).is_err());
        r.quote_id = "q012".into();
        r.liked = true;
        let u = build_url(&r).unwrap();
        assert!(u.starts_with("overlay.html?kind=quote&"), "{u}");
        assert!(u.ends_with("&quote=q012&liked=1"), "{u}");
        for bad in ["", "q", "012", "q12", "q1234567", "q01x", "Q012", "q012&x=1", "../q012"] {
            r.quote_id = bad.into();
            assert!(build_url(&r).is_err(), "{bad:?}");
        }
        assert!(valid_quote_id("q001") && valid_quote_id("q12345"));
    }

    #[test]
    fn firm_mode_url_has_no_skip() {
        let mut r = req("longBreak");
        r.allow_skip = false;
        assert!(build_url(&r).unwrap().contains("&skip=0&"));
    }

    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(|x| x.to_string()).collect()
    }

    #[test]
    fn one_window_per_monitor_on_first_show() {
        assert_eq!(plan(3, &[]), Plan { create: vec![0, 1, 2], close: vec![] });
    }

    #[test]
    fn nothing_to_do_when_every_monitor_is_covered() {
        assert_eq!(plan(2, &s(&["overlay-0", "overlay-1"])), Plan { create: vec![], close: vec![] });
    }

    #[test]
    fn an_external_display_plugged_in_mid_break_gets_a_window() {
        assert_eq!(plan(2, &s(&["overlay-0"])), Plan { create: vec![1], close: vec![] });
    }

    #[test]
    fn an_unplugged_display_loses_its_window() {
        assert_eq!(plan(1, &s(&["overlay-0", "overlay-1"])), Plan { create: vec![], close: s(&["overlay-1"]) });
    }

    #[test]
    fn malformed_labels_are_closed_and_gaps_filled() {
        assert_eq!(plan(2, &s(&["overlay-x", "overlay-1"])), Plan { create: vec![0], close: s(&["overlay-x"]) });
    }
}
