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

use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "player";

/// Runs inside the YouTube page on every load. Idempotent; main frame only.
const PAGE_SCRIPT: &str = r#"
(function () {
  if (window.top !== window || window.__ff) return;
  window.__ff = { paused: false, volume: 40 };
  var ticks = 0, clicks = 0;
  function report(s) {
    var want = '#ff-' + s;
    if (location.hash !== want) {
      try { history.replaceState(history.state, '', location.pathname + location.search + want); } catch (e) {}
    }
  }
  setInterval(function () {
    var v = document.querySelector('video');
    if (!v) { ticks++; report(ticks > 30 ? 'error' : 'loading'); return; }
    ticks = 0;
    v.volume = Math.min(1, Math.max(0, window.__ff.volume / 100));
    if (window.__ff.paused) {
      if (!v.paused) v.pause();
      report('paused');
      return;
    }
    if (v.paused) {
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
      if (++clicks % 4 === 0) {
        var b = document.querySelector('.ytp-large-play-button, .ytp-play-button');
        if (b && v.paused) b.click();
      }
      report('loading');
    } else {
      clicks = 0;
      report('playing');
    }
  }, 1000);
})();
"#;

/// What the player is doing, as the app shows it.
#[derive(Debug, PartialEq, Eq, Clone, Serialize)]
pub struct Status {
    pub state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

impl Status {
    fn of(state: &'static str) -> Self {
        Self { state, message: None }
    }
    fn error(msg: &str) -> Self {
        Self { state: "error", message: Some(msg.to_string()) }
    }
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
    match url.fragment() {
        Some("ff-playing") => Status::of("playing"),
        Some("ff-paused") => Status::of("paused"),
        Some("ff-error") => Status::error("This video can't be played here (private, removed or region-blocked)"),
        _ => Status::of("loading"),
    }
}

/// The script that tells the page what to do. Numbers only: nothing user-made is ever inserted.
pub fn control_script(paused: bool, volume: u8) -> String {
    format!(
        "window.__ff && (window.__ff.paused = {}, window.__ff.volume = {});",
        paused,
        volume.min(100)
    )
}

pub fn clamp_volume(v: i64) -> u8 {
    v.clamp(0, 100) as u8
}

/// Bumped on every start/stop so an old status monitor stops itself.
#[derive(Default)]
pub struct PlayerState {
    generation: AtomicU64,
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
    let script = format!("{PAGE_SCRIPT}\nwindow.__ff.volume = {vol};");
    let win = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
        .title("FocusFlow music")
        .inner_size(2.0, 2.0)
        .position(-20000.0, -20000.0)
        .decorations(false)
        .resizable(false)
        .shadow(false)
        .focused(false)
        .skip_taskbar(true)
        .initialization_script(&script)
        .on_navigation(|u| allowed_url(u))
        .build()
        .map_err(|e| e.to_string())?;
    // The script above starts at 40; make sure the chosen volume is in place for this load too.
    let _ = win.eval(&control_script(false, vol));

    let handle = app.clone();
    std::thread::spawn(move || monitor(handle, gen));
    Ok(())
}

fn monitor(app: AppHandle, gen: u64) {
    let mut last: Option<Status> = None;
    loop {
        std::thread::sleep(Duration::from_millis(1000));
        let current = app.state::<PlayerState>().generation.load(Ordering::SeqCst);
        if current != gen {
            return;
        }
        let Some(win) = app.get_webview_window(LABEL) else { return };
        let Ok(url) = win.url() else { continue };
        let status = status_from_url(&url);
        if last.as_ref() != Some(&status) {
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
    with_window(app, "window.__ff && (window.__ff.paused = false);")
}

pub fn pause(app: &AppHandle) -> Result<(), String> {
    with_window(app, "window.__ff && (window.__ff.paused = true);")
}

pub fn set_volume(app: &AppHandle, volume: i64) -> Result<(), String> {
    with_window(app, &format!("window.__ff && (window.__ff.volume = {});", clamp_volume(volume)))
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
    fn control_scripts_contain_only_numbers_and_booleans() {
        assert_eq!(control_script(true, 30), "window.__ff && (window.__ff.paused = true, window.__ff.volume = 30);");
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
