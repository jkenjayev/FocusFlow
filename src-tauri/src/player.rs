//! Focus music: a YouTube video or playlist played in a tiny off-screen window.
//!
//! Design notes (and why):
//! * The page is YouTube itself, opened as a normal top-level page. That is the only way that
//!   works for every public video: the IFrame API refuses to run from a local app origin.
//! * That window has no Tauri capability, so the remote page can never call into the app.
//! * The app never builds a URL from free text: only validated video/playlist ids are used, and
//!   navigation is limited to YouTube/Google hosts (cookie-consent pages included).
//! * Play, pause and volume are done by a small script that runs inside the page and reports
//!   its state through the URL fragment (`#ff-playing`, ...). No message channel is needed.
//! * The window is created once per track. Pausing keeps it (and the position) for the next
//!   focus block; stopping closes it.

use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, Url, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "player";

/// Runs inside the YouTube page on every load. Idempotent; main frame only.
const PAGE_SCRIPT: &str = include_str!("player_page.js");

/// What the player is doing, as the app shows it.
#[derive(Debug, PartialEq, Eq, Clone, Serialize)]
pub struct Status {
    pub state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    /// The video's title, as YouTube shows it (cleaned, at most 100 characters).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// Seconds played of the current video, and its length (absent for a live stream).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub position: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration: Option<u32>,
    /// It says "playing" but the sound keeps being muted by YouTube (the page could not fix it).
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub silent: bool,
}

impl Status {
    fn of(state: &'static str) -> Self {
        Self { state, message: None, title: None, position: None, duration: None, silent: false }
    }
    fn error(msg: &str) -> Self {
        Self { state: "error", message: Some(msg.to_string()), title: None, position: None, duration: None, silent: false }
    }
    fn reported(state: &'static str, r: Report) -> Self {
        Self { state, message: None, title: r.title, position: r.position, duration: r.duration, silent: r.silent }
    }
}

const MAX_TITLE_CHARS: usize = 100;
/// A week; nothing longer is a plausible position or length of a video we would play.
const MAX_SECONDS: u32 = 7 * 24 * 3600;

/// What the page said besides the state, already bounded.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Report {
    pub title: Option<String>,
    pub position: Option<u32>,
    pub duration: Option<u32>,
    pub silent: bool,
}

fn seconds(raw: &str) -> Option<u32> {
    raw.parse::<u32>().ok().filter(|n| *n <= MAX_SECONDS)
}

/// "playing&t=Title&p=12&d=300&m=1" -> ("playing", Report). Unknown keys and bad numbers are ignored.
/// A length of 0 means "no length" (a live stream), and the position never passes the length.
pub fn parse_report(rest: &str) -> (&str, Report) {
    let mut parts = rest.split('&');
    let state = parts.next().unwrap_or("");
    let mut r = Report::default();
    for part in parts {
        match part.split_once('=') {
            Some(("t", v)) => r.title = clean_title(v),
            Some(("p", v)) => r.position = seconds(v),
            Some(("d", v)) => r.duration = seconds(v).filter(|d| *d > 0),
            Some(("m", "1")) => r.silent = true,
            _ => {}
        }
    }
    if let (Some(p), Some(d)) = (r.position, r.duration) {
        r.position = Some(p.min(d));
    }
    (state, r)
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() && b[i + 1].is_ascii_hexdigit() && b[i + 2].is_ascii_hexdigit() {
            let hex = std::str::from_utf8(&b[i + 1..i + 3]).unwrap_or("00");
            out.push(u8::from_str_radix(hex, 16).unwrap_or(b'?'));
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The title comes from a web page, so it is treated as untrusted text: decoded, flattened to one
/// line without control characters, and cut to a fixed length. It is only ever shown as text.
pub fn clean_title(raw: &str) -> Option<String> {
    let flat: String = percent_decode(raw).chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let one_line = flat.split_whitespace().collect::<Vec<_>>().join(" ");
    let cut: String = one_line.chars().take(MAX_TITLE_CHARS).collect();
    if cut.is_empty() { None } else { Some(cut) }
}

fn is_id(s: &str, min: usize, max: usize) -> bool {
    (min..=max).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// The page to open for a validated video and/or playlist id.
pub fn build_url(video: Option<&str>, list: Option<&str>) -> Result<Url, String> {
    let video = video.filter(|v| !v.is_empty());
    let list = list.filter(|l| !l.is_empty());
    if let Some(v) = video {
        if !is_id(v, 11, 11) {
            return Err("invalid YouTube video id".into());
        }
    }
    if let Some(l) = list {
        if !is_id(l, 10, 60) {
            return Err("invalid YouTube playlist id".into());
        }
    }
    let mut url = Url::parse("https://www.youtube.com/watch").map_err(|e| e.to_string())?;
    {
        let mut q = url.query_pairs_mut();
        match (video, list) {
            (None, None) => return Err("no YouTube video or playlist".into()),
            (Some(v), Some(l)) => {
                q.append_pair("v", v);
                q.append_pair("list", l);
            }
            (Some(v), None) => {
                q.append_pair("v", v);
            }
            (None, Some(l)) => {
                q.append_pair("list", l);
            }
        }
    }
    Ok(url)
}

/// Hosts the player window may visit (the video page, its consent screen, redirects).
pub fn allowed_host(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    ["youtube.com", "youtube-nocookie.com", "youtu.be", "google.com", "gstatic.com", "googlevideo.com", "ytimg.com"]
        .iter()
        .any(|d| h == *d || h.ends_with(&format!(".{d}")))
}

pub fn allowed_url(url: &Url) -> bool {
    url.scheme() == "https" && url.host_str().map(allowed_host).unwrap_or(false)
}

/// Reads the state the page script left in the URL fragment.
pub fn status_from_url(url: &Url) -> Status {
    if url.host_str().map(|h| h.starts_with("consent.")).unwrap_or(false) {
        return Status::error("YouTube is asking for cookie consent; open it once in a browser, or use another link");
    }
    let Some(rest) = url.fragment().and_then(|f| f.strip_prefix("ff-")) else {
        return Status::of("loading");
    };
    let (state, report) = parse_report(rest);
    match state {
        "playing" => Status::reported("playing", report),
        "paused" => Status::reported("paused", report),
        "error" => Status::error("This video can't be played here (private, removed or region-blocked)"),
        _ => Status::reported("loading", report),
    }
}

/// The script that tells the page what to do, then runs one check right away (the page's own timer
/// can be throttled while the window is hidden). Numbers only: nothing user-made is ever inserted.
pub fn control_script(paused: bool, volume: u8) -> String {
    format!(
        "window.__ff && (window.__ff.paused = {}, window.__ff.volume = {}, window.__ff.tick && window.__ff.tick());",
        paused,
        volume.min(100)
    )
}

/// Where the nearly invisible player window sits: the bottom-left corner of the primary display, inside it
/// (physical pixels). It has to be ON a display: a window parked far off-screen counts as hidden, and
/// WebKit then suspends the video and will not resume it (the "plays, then silently stops" bug).
pub fn corner_position(mon_x: i32, mon_y: i32, mon_h: u32, scale: f64) -> (i32, i32) {
    let side = (PLAYER_SIDE_PT * scale).ceil() as i32;
    (mon_x, mon_y + mon_h as i32 - side)
}

/// Side of the player window in points.
pub const PLAYER_SIDE_PT: f64 = 2.0;

/// Longest position the page accepts (matches the longest video length it reports, in seconds).
pub const MAX_SEEK_SECONDS: i64 = 172_800;

/// The script that jumps to a position. A whole number only: nothing user-made is inserted.
pub fn seek_script(seconds: i64) -> String {
    format!("window.__ff && window.__ff.seek && window.__ff.seek({});", seconds.clamp(0, MAX_SEEK_SECONDS))
}

pub fn clamp_volume(v: i64) -> u8 {
    v.clamp(0, 100) as u8
}

/// Bumped on every start/stop so an old status monitor stops itself.
pub struct PlayerState {
    generation: AtomicU64,
    desired: Mutex<Desired>,
}

impl Default for PlayerState {
    fn default() -> Self {
        Self { generation: AtomicU64::new(0), desired: Mutex::new(Desired::default()) }
    }
}

/// What the user wants right now. Kept here, not only inside the page: YouTube may reload the
/// page (consent, redirects, a new playlist item), and a fresh page would start playing again even
/// though the user paused. The monitor re-applies this every second.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Desired {
    pub paused: bool,
    pub volume: u8,
}

impl Default for Desired {
    fn default() -> Self {
        Self { paused: false, volume: 40 }
    }
}

impl PlayerState {
    fn desired(&self) -> Desired {
        self.desired.lock().map(|d| *d).unwrap_or_default()
    }
    fn update(&self, f: impl FnOnce(&mut Desired)) -> Desired {
        match self.desired.lock() {
            Ok(mut d) => {
                f(&mut d);
                *d
            }
            Err(_) => Desired::default(),
        }
    }
}

fn emit(app: &AppHandle, s: &Status) {
    let _ = app.emit("player-status", s);
}

pub fn start(app: &AppHandle, video: Option<String>, list: Option<String>, volume: i64) -> Result<(), String> {
    let url = build_url(video.as_deref(), list.as_deref())?;
    close(app);
    let gen = app
        .state::<PlayerState>()
        .generation
        .fetch_add(1, Ordering::SeqCst)
        + 1;
    emit(app, &Status::of("loading"));

    let vol = clamp_volume(volume);
    let want = app.state::<PlayerState>().update(|d| *d = Desired { paused: false, volume: vol });
    // Every page load starts from what the user wants now, never from a default.
    let script = format!("{PAGE_SCRIPT}\n{}", control_script(want.paused, want.volume));
    let (cx, cy) = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| corner_position(m.position().x, m.position().y, m.size().height, m.scale_factor()))
        .unwrap_or((0, 0));
    let win = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
        .title("FocusFlow music")
        .inner_size(PLAYER_SIDE_PT, PLAYER_SIDE_PT)
        .decorations(false)
        .resizable(false)
        .shadow(false)
        .focused(false)
        .skip_taskbar(true)
        .visible_on_all_workspaces(true)
        .initialization_script(&script)
        // Without this WebKit slows or suspends the page's timers and media handling.
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
        .on_navigation(|u| allowed_url(u))
        .build()
        .map_err(|e| e.to_string())?;
    // Kept on a display (so the page counts as visible and the video is never suspended), but a
    // 2 pt dot that is almost transparent, above every window (the break overlay too), and ignores the mouse.
    let _ = win.set_position(PhysicalPosition::new(cx, cy));
    let _ = win.set_ignore_cursor_events(true);
    crate::level::set(&win, crate::level::PLAYER);
    crate::level::set_behavior(&win, crate::level::OVERLAY_BEHAVIOR);
    crate::level::set_alpha(&win, 0.01);
    let _ = win.eval(&control_script(want.paused, want.volume));

    let handle = app.clone();
    std::thread::spawn(move || monitor(handle, gen));
    Ok(())
}

/// Player diagnostics: `~/Library/Logs/FocusFlow/player.log` (started afresh above this size, the old one kept as `.1`).
pub const LOG_MAX_BYTES: u64 = 200_000;
/// How often (in seconds) the monitor writes a log line when nothing changed.
pub const LOG_EVERY_SECS: u64 = 5;

/// The page's report without the video title (nothing personal goes in the log): `ff-playing&p=12&d=300&dg=17.4.2.v`.
pub fn log_fragment(fragment: &str) -> String {
    fragment.split('&').filter(|p| !p.starts_with("t=")).collect::<Vec<_>>().join("&")
}

pub fn log_line(epoch_secs: u64, want: Desired, fragment: &str) -> String {
    format!(
        "{epoch_secs} want={} vol={} | {}\n",
        if want.paused { "paused" } else { "play" },
        want.volume,
        log_fragment(fragment)
    )
}

fn append_log(line: &str) {
    use std::io::Write;
    let Some(home) = std::env::var_os("HOME") else { return };
    let dir = std::path::Path::new(&home).join("Library/Logs/FocusFlow");
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    let file = dir.join("player.log");
    if std::fs::metadata(&file).map(|m| m.len() > LOG_MAX_BYTES).unwrap_or(false) {
        let _ = std::fs::rename(&file, dir.join("player.log.1"));
    }
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&file) {
        let _ = f.write_all(line.as_bytes());
    }
}

fn now_secs() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn monitor(app: AppHandle, gen: u64) {
    let mut last: Option<Status> = None;
    let mut ticks: u64 = 0;
    append_log(&format!("{} --- player window started\n", now_secs()));
    loop {
        std::thread::sleep(Duration::from_millis(1000));
        let current = app.state::<PlayerState>().generation.load(Ordering::SeqCst);
        if current != gen {
            return;
        }
        let Some(win) = app.get_webview_window(LABEL) else { return };
        let want = app.state::<PlayerState>().desired();
        let _ = win.eval(&control_script(want.paused, want.volume));
        let Ok(url) = win.url() else { continue };
        let status = status_from_url(&url);
        ticks += 1;
        let changed = last.as_ref() != Some(&status);
        if changed || ticks % LOG_EVERY_SECS == 0 {
            append_log(&log_line(now_secs(), want, url.fragment().unwrap_or("(no report yet)")));
        }
        if changed {
            emit(&app, &status);
            last = Some(status);
        }
    }
}

fn with_window(app: &AppHandle, script: &str) -> Result<(), String> {
    match app.get_webview_window(LABEL) {
        Some(w) => w.eval(script).map_err(|e| e.to_string()),
        None => Err("the music player is not running".into()),
    }
}

pub fn resume(app: &AppHandle) -> Result<(), String> {
    let d = app.state::<PlayerState>().update(|d| d.paused = false);
    with_window(app, &control_script(d.paused, d.volume))
}

pub fn pause(app: &AppHandle) -> Result<(), String> {
    let d = app.state::<PlayerState>().update(|d| d.paused = true);
    with_window(app, &control_script(d.paused, d.volume))
}

pub fn set_volume(app: &AppHandle, volume: i64) -> Result<(), String> {
    let d = app.state::<PlayerState>().update(|d| d.volume = clamp_volume(volume));
    with_window(app, &control_script(d.paused, d.volume))
}

/// Jumps to `seconds` in the loaded video (the progress bar in the popover and island).
pub fn seek(app: &AppHandle, seconds: i64) -> Result<(), String> {
    with_window(app, &seek_script(seconds))
}

pub fn close(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.destroy();
    }
}

pub fn stop(app: &AppHandle) {
    app.state::<PlayerState>().generation.fetch_add(1, Ordering::SeqCst);
    close(app);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_watch_urls_from_valid_ids() {
        assert_eq!(build_url(Some("dQw4w9WgXcQ"), None).unwrap().as_str(), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
        assert_eq!(
            build_url(Some("dQw4w9WgXcQ"), Some("PLabcdefghij")).unwrap().as_str(),
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghij"
        );
        assert_eq!(build_url(None, Some("PLabcdefghij")).unwrap().as_str(), "https://www.youtube.com/watch?list=PLabcdefghij");
    }

    #[test]
    fn rejects_bad_or_missing_ids() {
        assert!(build_url(None, None).is_err());
        assert!(build_url(Some(""), Some("")).is_err());
        assert!(build_url(Some("short"), None).is_err());
        assert!(build_url(Some("dQw4w9WgXc&"), None).is_err());
        assert!(build_url(Some("dQw4w9WgXcQ/../x"), None).is_err());
        assert!(build_url(None, Some("a b c d e f g h")).is_err());
        assert!(build_url(None, Some("x")).is_err());
        assert!(build_url(None, Some(&"a".repeat(61))).is_err());
    }

    #[test]
    fn an_injected_id_never_changes_the_host_or_adds_parameters() {
        assert!(build_url(Some("a&b=c&d=e&f"), None).is_err());
        let u = build_url(Some("dQw4w9WgXcQ"), Some("PL-_abcdefgh")).unwrap();
        assert_eq!(u.host_str(), Some("www.youtube.com"));
        assert_eq!(u.query_pairs().count(), 2);
    }

    #[test]
    fn navigation_is_limited_to_youtube_and_google_over_https() {
        for ok in [
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "https://consent.youtube.com/m?continue=x",
            "https://accounts.google.com/x",
            "https://rr1.googlevideo.com/videoplayback",
        ] {
            assert!(allowed_url(&Url::parse(ok).unwrap()), "{ok}");
        }
        for bad in [
            "http://www.youtube.com/watch",
            "https://youtube.com.evil.example/watch",
            "https://evil.example/?u=www.youtube.com",
            "https://notyoutube.com/",
            "file:///etc/passwd",
            "tauri://localhost/index.html",
        ] {
            assert!(!allowed_url(&Url::parse(bad).unwrap()), "{bad}");
        }
    }

    #[test]
    fn status_comes_from_the_fragment_and_the_consent_host() {
        let st = |s: &str| status_from_url(&Url::parse(s).unwrap());
        assert_eq!(st("https://www.youtube.com/watch?v=x#ff-playing").state, "playing");
        assert_eq!(st("https://www.youtube.com/watch?v=x#ff-paused").state, "paused");
        assert_eq!(st("https://www.youtube.com/watch?v=x#ff-loading").state, "loading");
        assert_eq!(st("https://www.youtube.com/watch?v=x").state, "loading");
        assert_eq!(st("https://www.youtube.com/watch?v=x#other").state, "loading");
        let err = st("https://www.youtube.com/watch?v=x#ff-error");
        assert_eq!(err.state, "error");
        assert!(err.message.unwrap().contains("can't be played"));
        assert_eq!(st("https://consent.youtube.com/m?x=1").state, "error");
    }

    #[test]
    fn the_title_rides_along_with_the_state() {
        let st = |s: &str| status_from_url(&Url::parse(s).unwrap());
        let p = st("https://www.youtube.com/watch?v=x#ff-playing&t=Lofi%20Hip%20Hop%20Radio%20%F0%9F%8E%A7");
        assert_eq!((p.state, p.title.as_deref()), ("playing", Some("Lofi Hip Hop Radio 🎧")));
        assert_eq!(st("https://www.youtube.com/watch?v=x#ff-paused&t=Rain").title.as_deref(), Some("Rain"));
        assert_eq!(st("https://www.youtube.com/watch?v=x#ff-playing").title, None);
        assert_eq!(st("https://www.youtube.com/watch?v=x#ff-playing&t=").title, None);
        // An error never carries a title; an unknown state is just "loading".
        assert_eq!(st("https://www.youtube.com/watch?v=x#ff-error&t=Hello").title, None);
        assert_eq!(st("https://www.youtube.com/watch?v=x#ff-weird&t=Hi").state, "loading");
    }

    #[test]
    fn position_length_and_silence_come_from_the_page() {
        let st = |s: &str| status_from_url(&Url::parse(s).unwrap());
        let s = st("https://www.youtube.com/watch?v=x#ff-playing&t=Rain&p=151&d=598");
        assert_eq!((s.state, s.position, s.duration, s.silent), ("playing", Some(151), Some(598), false));
        let m = st("https://www.youtube.com/watch?v=x#ff-playing&t=Rain&p=10&d=300&m=1");
        assert!(m.silent && m.state == "playing", "muted again and again");
        // A live stream: no length, so no bar.
        let live = st("https://www.youtube.com/watch?v=x#ff-playing&t=Radio&p=4000");
        assert_eq!((live.position, live.duration), (Some(4000), None));
        // The page cannot make the bar overflow: position is cut to the length.
        assert_eq!(st("https://www.youtube.com/watch?v=x#ff-playing&p=900&d=300").position, Some(300));
    }

    #[test]
    fn bad_numbers_and_unknown_keys_are_ignored() {
        let (state, r) = parse_report("playing&p=-5&d=abc&x=1&m=0&p2=7&t=");
        assert_eq!(state, "playing");
        assert_eq!(r, Report::default());
        let (_, r) = parse_report("playing&p=99999999999&d=99999999999");
        assert_eq!((r.position, r.duration), (None, None), "beyond a week is not a position");
        let (_, r) = parse_report("playing&d=0&p=5");
        assert_eq!((r.position, r.duration), (Some(5), None), "a zero length means no length");
        let (_, r) = parse_report("paused&p=3.5&d=60.2");
        assert_eq!((r.position, r.duration), (None, None), "only whole seconds are accepted");
        assert_eq!(parse_report("").0, "");
    }

    #[test]
    fn a_status_without_numbers_serialises_without_them() {
        let j = serde_json::to_string(&Status::of("loading")).unwrap();
        assert_eq!(j, r#"{"state":"loading"}"#);
        let s = Status { state: "playing", message: None, title: None, position: Some(1), duration: Some(2), silent: true };
        assert_eq!(serde_json::to_string(&s).unwrap(), r#"{"state":"playing","position":1,"duration":2,"silent":true}"#);
    }

    #[test]
    fn a_hostile_title_is_flattened_and_bounded() {
        assert_eq!(clean_title("a%0Ab%09c%00d").as_deref(), Some("a b c d"));
        assert_eq!(clean_title("%20%20%20"), None);
        assert_eq!(clean_title(&"x".repeat(500)).unwrap().chars().count(), MAX_TITLE_CHARS);
        assert_eq!(clean_title(&"é".repeat(500)).unwrap().chars().count(), MAX_TITLE_CHARS, "counts characters, not bytes");
        // Markup stays plain text: it is only ever rendered as text by the app.
        assert_eq!(clean_title("%3Cscript%3Ealert(1)%3C%2Fscript%3E").as_deref(), Some("<script>alert(1)</script>"));
        // Broken percent escapes never panic.
        assert_eq!(clean_title("100%").as_deref(), Some("100%"));
        assert_eq!(clean_title("%zz%4").as_deref(), Some("%zz%4"));
        assert!(clean_title("%FF%FE").is_some());
    }

    #[test]
    fn the_user_wish_survives_a_page_reload() {
        let st = PlayerState::default();
        assert_eq!(st.desired(), Desired { paused: false, volume: 40 });
        assert_eq!(st.update(|d| d.paused = true), Desired { paused: true, volume: 40 });
        st.update(|d| d.volume = 15);
        // The script a fresh page gets (and the monitor re-applies each second) keeps it paused.
        let d = st.desired();
        assert_eq!(control_script(d.paused, d.volume), "window.__ff && (window.__ff.paused = true, window.__ff.volume = 15, window.__ff.tick && window.__ff.tick());");
        st.update(|d| d.paused = false);
        assert!(!st.desired().paused);
    }

    #[test]
    fn the_player_window_sits_inside_the_primary_display_not_far_off_screen() {
        // 14" MacBook Pro, 2x: the 2 pt dot is 4 px, flush with the bottom-left corner.
        assert_eq!(corner_position(0, 0, 1964, 2.0), (0, 1960));
        // A display placed left of / above the origin keeps its own offset.
        assert_eq!(corner_position(-1920, -200, 1080, 1.0), (-1920, -200 + 1080 - 2));
        let (x, y) = corner_position(0, 0, 982, 1.0);
        assert!(x >= 0 && y >= 0, "never a large negative position like the old (-20000, -20000)");
    }

    #[test]
    fn the_player_log_has_no_title_and_is_one_line() {
        let l = log_line(1796023000, Desired { paused: false, volume: 25 }, "ff-playing&t=My%20Private%20Mix&p=122&d=3638&dg=14.4.1.v");
        assert_eq!(l, "1796023000 want=play vol=25 | ff-playing&p=122&d=3638&dg=14.4.1.v\n");
        assert!(!l.contains("Private"));
        assert_eq!(l.matches('\n').count(), 1);
        assert_eq!(log_fragment("ff-paused"), "ff-paused");
        assert!(log_line(1, Desired { paused: true, volume: 0 }, "x").contains("want=paused"));
    }

    #[test]
    fn seek_script_is_one_bounded_whole_number() {
        assert_eq!(seek_script(125), "window.__ff && window.__ff.seek && window.__ff.seek(125);");
        assert!(seek_script(-9).ends_with("seek(0);"));
        assert!(seek_script(i64::MAX).ends_with("seek(172800);"));
    }

    #[test]
    fn control_scripts_contain_only_numbers_and_booleans() {
        assert_eq!(control_script(true, 30), "window.__ff && (window.__ff.paused = true, window.__ff.volume = 30, window.__ff.tick && window.__ff.tick());");
        assert!(control_script(false, 250).contains("volume = 100"));
        assert_eq!(clamp_volume(-5), 0);
        assert_eq!(clamp_volume(500), 100);
        assert_eq!(clamp_volume(42), 42);
    }

    #[test]
    fn status_serialises_without_an_empty_message() {
        assert_eq!(serde_json::to_string(&Status::of("playing")).unwrap(), r#"{"state":"playing"}"#);
        assert!(serde_json::to_string(&Status::error("x")).unwrap().contains("\"message\":\"x\""));
    }

    #[test]
    fn page_script_is_guarded_and_idempotent() {
        assert!(PAGE_SCRIPT.contains("window.top !== window"));
        assert!(PAGE_SCRIPT.contains("window.__ff)"));
    }
}
