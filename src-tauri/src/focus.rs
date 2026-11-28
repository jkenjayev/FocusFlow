//! macOS focus controls: Do Not Disturb (via a user-installed Shortcut), audio mute,
//! media pause, and hiding/quitting distracting apps.
//!
//! Safety rules enforced here (and unit tested):
//! * user supplied names are passed as separate process arguments, never spliced into
//!   AppleScript text, so a malicious app name cannot inject code;
//! * names starting with '-' are rejected so they can't be read as options;
//! * every external call has a timeout (a permission dialog must never hang the app);
//! * absolute binary paths, so a poisoned PATH cannot hijack them.

use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::thread::sleep;
use std::time::{Duration, Instant};

pub const OSASCRIPT: &str = "/usr/bin/osascript";
pub const SHORTCUTS: &str = "/usr/bin/shortcuts";
pub const PGREP: &str = "/usr/bin/pgrep";

/// Apps that must never be hidden or quit by the blocklist.
const PROTECTED: &[&str] = &[
    "FocusFlow",
    "Finder",
    "loginwindow",
    "SystemUIServer",
    "Dock",
    "System Events",
    "WindowServer",
];

pub trait Runner: Send + Sync {
    fn run(&self, program: &str, args: &[String]) -> Result<String, String>;
}

pub struct SystemRunner {
    pub timeout: Duration,
}

impl Default for SystemRunner {
    fn default() -> Self {
        Self { timeout: Duration::from_secs(8) }
    }
}

impl Runner for SystemRunner {
    fn run(&self, program: &str, args: &[String]) -> Result<String, String> {
        let mut child = Command::new(program)
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("could not start {program}: {e}"))?;
        let start = Instant::now();
        loop {
            match child.try_wait() {
                Ok(Some(status)) => {
                    let mut out = String::new();
                    let mut err = String::new();
                    if let Some(mut s) = child.stdout.take() {
                        let _ = s.read_to_string(&mut out);
                    }
                    if let Some(mut s) = child.stderr.take() {
                        let _ = s.read_to_string(&mut err);
                    }
                    return if status.success() {
                        Ok(out.trim().to_string())
                    } else {
                        Err(first_line(&err).unwrap_or_else(|| format!("{program} failed")))
                    };
                }
                Ok(None) => {
                    if start.elapsed() > self.timeout {
                        let _ = child.kill();
                        let _ = child.wait();
                        return Err(format!("{program} timed out"));
                    }
                    sleep(Duration::from_millis(25));
                }
                Err(e) => return Err(e.to_string()),
            }
        }
    }
}

fn first_line(s: &str) -> Option<String> {
    s.lines().map(str::trim).find(|l| !l.is_empty()).map(str::to_string)
}

/// Names of apps / shortcuts coming from settings.
pub fn validate_label(name: &str, what: &str) -> Result<String, String> {
    let n = name.trim();
    if n.is_empty() || n.len() > 120 || n.starts_with('-') || n.chars().any(|c| c.is_control()) {
        return Err(format!("invalid {what} name"));
    }
    Ok(n.to_string())
}

pub fn is_protected(app: &str) -> bool {
    PROTECTED.iter().any(|p| p.eq_ignore_ascii_case(app))
}

/// Builds `osascript -e line1 -e line2 ... <args>`: user data only ever goes in `args`.
pub fn script_args(lines: &[&str], args: &[String]) -> Vec<String> {
    let mut v = Vec::with_capacity(lines.len() * 2 + args.len());
    for l in lines {
        v.push("-e".to_string());
        v.push((*l).to_string());
    }
    v.extend(args.iter().cloned());
    v
}

const HIDE_SCRIPT: &[&str] = &[
    "on run argv",
    "tell application \"System Events\"",
    "repeat with n in argv",
    "set appName to contents of n",
    "if exists (process appName) then set visible of process appName to false",
    "end repeat",
    "end tell",
    "end run",
];

const QUIT_SCRIPT: &[&str] = &[
    "on run argv",
    "repeat with n in argv",
    "set appName to contents of n",
    "tell application \"System Events\"",
    "set isRunning to exists (process appName)",
    "end tell",
    "if isRunning then tell application appName to quit",
    "end repeat",
    "end run",
];

#[derive(Debug, PartialEq, Eq, Clone)]
pub struct VolumeSettings {
    pub volume: Option<u8>,
    pub muted: Option<bool>,
}

/// Parses `output volume:50, input volume:75, alert volume:100, output muted:false`.
pub fn parse_volume_settings(s: &str) -> VolumeSettings {
    let mut v = VolumeSettings { volume: None, muted: None };
    for part in s.split(',') {
        let part = part.trim();
        if let Some(x) = part.strip_prefix("output volume:") {
            v.volume = x.trim().parse::<u8>().ok();
        } else if let Some(x) = part.strip_prefix("output muted:") {
            v.muted = match x.trim() {
                "true" => Some(true),
                "false" => Some(false),
                _ => None, // "missing value": the device has no mute switch
            };
        }
    }
    v
}

/// How to put the sound back the way it was.
#[derive(Debug, PartialEq, Eq, Clone)]
enum AudioRestore {
    Unmute,
    Volume(u8),
}

pub struct FocusController<R: Runner> {
    runner: R,
    audio: Mutex<Option<AudioRestore>>,
    dnd_off: Mutex<Option<String>>,
    bgs_off: Mutex<Option<String>>,
}

impl<R: Runner> FocusController<R> {
    pub fn new(runner: R) -> Self {
        Self { runner, audio: Mutex::new(None), dnd_off: Mutex::new(None), bgs_off: Mutex::new(None) }
    }

    fn osa(&self, lines: &[&str], args: &[String]) -> Result<String, String> {
        self.runner.run(OSASCRIPT, &script_args(lines, args))
    }

    // ---- Do Not Disturb (Shortcuts) --------------------------------------

    pub fn dnd_enable(&self, on_shortcut: &str, off_shortcut: &str) -> Result<(), String> {
        let on = validate_label(on_shortcut, "shortcut")?;
        let off = validate_label(off_shortcut, "shortcut")?;
        self.runner.run(SHORTCUTS, &["run".into(), on])?;
        *self.dnd_off.lock().map_err(|e| e.to_string())? = Some(off);
        Ok(())
    }

    /// Runs the stored "off" shortcut, only if we turned Focus on ourselves.
    pub fn dnd_disable(&self) -> Result<(), String> {
        let off = self.dnd_off.lock().map_err(|e| e.to_string())?.take();
        match off {
            Some(name) => self.runner.run(SHORTCUTS, &["run".into(), name]).map(|_| ()),
            None => Ok(()),
        }
    }

    // ---- Background Sounds (macOS Hearing), same Shortcuts approach ------------

    /// Runs the user's "turn Background Sounds on" shortcut and remembers the "off" one.
    pub fn bgsounds_enable(&self, on_shortcut: &str, off_shortcut: &str) -> Result<(), String> {
        let on = validate_label(on_shortcut, "shortcut")?;
        let off = validate_label(off_shortcut, "shortcut")?;
        self.runner.run(SHORTCUTS, &["run".into(), on])?;
        *self.bgs_off.lock().map_err(|e| e.to_string())? = Some(off);
        Ok(())
    }

    /// Runs the "off" shortcut, only if we turned the sounds on ourselves.
    pub fn bgsounds_disable(&self) -> Result<(), String> {
        let off = self.bgs_off.lock().map_err(|e| e.to_string())?.take();
        match off {
            Some(name) => self.runner.run(SHORTCUTS, &["run".into(), name]).map(|_| ()),
            None => Ok(()),
        }
    }

    pub fn shortcuts_list(&self) -> Result<Vec<String>, String> {
        let out = self.runner.run(SHORTCUTS, &["list".into()])?;
        Ok(out.lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect())
    }

    // ---- audio -------------------------------------------------------------

    /// Silences output. Remembers what it changed; never touches sound that was already muted.
    pub fn audio_silence(&self) -> Result<(), String> {
        let mut slot = self.audio.lock().map_err(|e| e.to_string())?;
        if slot.is_some() {
            return Ok(()); // already silenced by us
        }
        let settings = parse_volume_settings(&self.osa(&["get volume settings"], &[])?);
        match settings.muted {
            Some(true) => Ok(()), // user muted it: leave it alone, restore nothing
            Some(false) => {
                self.osa(&["set volume output muted true"], &[])?;
                *slot = Some(AudioRestore::Unmute);
                Ok(())
            }
            None => {
                let current = settings.volume.unwrap_or(50);
                self.osa(&["set volume output volume 0"], &[])?;
                *slot = Some(AudioRestore::Volume(current));
                Ok(())
            }
        }
    }

    pub fn audio_restore(&self) -> Result<(), String> {
        let restore = self.audio.lock().map_err(|e| e.to_string())?.take();
        match restore {
            Some(AudioRestore::Unmute) => self.osa(&["set volume output muted false"], &[]).map(|_| ()),
            Some(AudioRestore::Volume(v)) => {
                self.osa(&[&format!("set volume output volume {}", v.min(100))], &[]).map(|_| ())
            }
            None => Ok(()),
        }
    }

    // ---- media -------------------------------------------------------------

    /// Pauses Music and Spotify if they are running and playing. Returns the apps paused.
    pub fn media_pause(&self) -> Vec<String> {
        let mut paused = Vec::new();
        for app in ["Music", "Spotify"] {
            if self.runner.run(PGREP, &["-x".into(), app.into()]).is_err() {
                continue; // not running: do not launch it
            }
            let line = format!("tell application \"{app}\" to if player state is playing then pause");
            if self.osa(&[&line], &[]).is_ok() {
                paused.push(app.to_string());
            }
        }
        paused
    }

    // ---- apps --------------------------------------------------------------

    pub fn apps_hide(&self, names: &[String], quit: bool) -> Result<usize, String> {
        let mut clean = Vec::new();
        for n in names.iter().take(50) {
            let n = validate_label(n, "app")?;
            if !is_protected(&n) {
                clean.push(n);
            }
        }
        if clean.is_empty() {
            return Ok(0);
        }
        let script = if quit { QUIT_SCRIPT } else { HIDE_SCRIPT };
        self.osa(script, &clean)?;
        Ok(clean.len())
    }

    pub fn apps_running(&self) -> Result<Vec<String>, String> {
        let out = self.osa(
            &["tell application \"System Events\" to get name of every process whose background only is false"],
            &[],
        )?;
        let mut apps: Vec<String> = out
            .split(", ")
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty() && !is_protected(s))
            .collect();
        apps.sort_by_key(|a| a.to_lowercase());
        apps.dedup();
        Ok(apps)
    }

    /// Undo everything we changed. Called when the app exits.
    pub fn release_all(&self) {
        let _ = self.audio_restore();
        let _ = self.dnd_disable();
        let _ = self.bgsounds_disable();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;

    #[derive(Default)]
    struct FakeRunner {
        calls: Mutex<Vec<(String, Vec<String>)>>,
        /// (program, substring in joined args) -> reply
        replies: Mutex<Vec<(String, String, Result<String, String>)>>,
    }

    impl FakeRunner {
        fn reply(&self, program: &str, contains: &str, r: Result<&str, &str>) {
            self.replies.lock().unwrap().push((
                program.into(),
                contains.into(),
                r.map(String::from).map_err(String::from),
            ));
        }
        fn calls(&self) -> Vec<(String, Vec<String>)> {
            self.calls.lock().unwrap().clone()
        }
        fn joined(&self) -> Vec<String> {
            self.calls().into_iter().map(|(p, a)| format!("{p} {}", a.join(" "))).collect()
        }
    }

    impl Runner for Arc<FakeRunner> {
        fn run(&self, program: &str, args: &[String]) -> Result<String, String> {
            self.calls.lock().unwrap().push((program.into(), args.to_vec()));
            let joined = args.join(" ");
            for (p, c, r) in self.replies.lock().unwrap().iter() {
                if p == program && joined.contains(c.as_str()) {
                    return r.clone();
                }
            }
            Ok(String::new())
        }
    }

    fn controller() -> (FocusController<Arc<FakeRunner>>, Arc<FakeRunner>) {
        let r = Arc::new(FakeRunner::default());
        (FocusController::new(r.clone()), r)
    }

    #[test]
    fn labels_reject_option_like_empty_and_control_chars() {
        assert!(validate_label("-rf", "app").is_err());
        assert!(validate_label("", "app").is_err());
        assert!(validate_label("a\nb", "app").is_err());
        assert!(validate_label(&"x".repeat(121), "app").is_err());
        assert_eq!(validate_label("  Telegram ", "app").unwrap(), "Telegram");
    }

    #[test]
    fn app_names_are_never_spliced_into_script_text() {
        let evil = "X\" to quit\nend tell\ndo shell script \"rm -rf ~\"".replace('\n', " ");
        let args = script_args(HIDE_SCRIPT, &[evil.clone()]);
        let script_part: String = args[..args.len() - 1].join("\n");
        assert!(!script_part.contains("rm -rf"));
        assert_eq!(args.last().unwrap(), &evil);
    }

    #[test]
    fn protected_apps_are_never_hidden() {
        let (c, r) = controller();
        let n = c.apps_hide(&["Finder".into(), "focusflow".into(), "Telegram".into()], false).unwrap();
        assert_eq!(n, 1);
        let last = r.calls().pop().unwrap();
        assert_eq!(last.1.last().unwrap(), "Telegram");
        assert!(!last.1.iter().any(|a| a == "Finder"));
    }

    #[test]
    fn only_protected_apps_means_no_call() {
        let (c, r) = controller();
        assert_eq!(c.apps_hide(&["Finder".into()], true).unwrap(), 0);
        assert!(r.calls().is_empty());
    }

    #[test]
    fn quit_uses_the_quit_script_and_hide_the_hide_script() {
        let (c, r) = controller();
        c.apps_hide(&["Slack".into()], true).unwrap();
        c.apps_hide(&["Slack".into()], false).unwrap();
        let j = r.joined();
        assert!(j[0].contains("to quit"));
        assert!(j[1].contains("set visible of process"));
    }

    #[test]
    fn rejects_bad_app_name_in_list() {
        let (c, _) = controller();
        assert!(c.apps_hide(&["-evil".into()], false).is_err());
    }

    #[test]
    fn parses_volume_settings() {
        let v = parse_volume_settings("output volume:42, input volume:75, alert volume:100, output muted:false");
        assert_eq!(v, VolumeSettings { volume: Some(42), muted: Some(false) });
        let v = parse_volume_settings("output volume:missing value, input volume:75, output muted:missing value");
        assert_eq!(v, VolumeSettings { volume: None, muted: None });
        assert_eq!(parse_volume_settings("output muted:true").muted, Some(true));
        assert_eq!(parse_volume_settings("garbage"), VolumeSettings { volume: None, muted: None });
    }

    #[test]
    fn silence_then_restore_unmutes_only_what_we_muted() {
        let (c, r) = controller();
        r.reply(OSASCRIPT, "get volume settings", Ok("output volume:40, output muted:false"));
        c.audio_silence().unwrap();
        c.audio_restore().unwrap();
        let j = r.joined().join("\n");
        assert!(j.contains("set volume output muted true"));
        assert!(j.contains("set volume output muted false"));
    }

    #[test]
    fn already_muted_sound_is_left_alone() {
        let (c, r) = controller();
        r.reply(OSASCRIPT, "get volume settings", Ok("output volume:40, output muted:true"));
        c.audio_silence().unwrap();
        c.audio_restore().unwrap();
        let j = r.joined().join("\n");
        assert!(!j.contains("set volume"), "must not touch audio the user already muted: {j}");
    }

    #[test]
    fn devices_without_a_mute_switch_use_volume_zero_and_restore_it() {
        let (c, r) = controller();
        r.reply(OSASCRIPT, "get volume settings", Ok("output volume:63, output muted:missing value"));
        c.audio_silence().unwrap();
        c.audio_restore().unwrap();
        let j = r.joined().join("\n");
        assert!(j.contains("set volume output volume 0"));
        assert!(j.contains("set volume output volume 63"));
    }

    #[test]
    fn silencing_twice_does_not_lose_the_original_state() {
        let (c, r) = controller();
        r.reply(OSASCRIPT, "get volume settings", Ok("output volume:40, output muted:false"));
        c.audio_silence().unwrap();
        c.audio_silence().unwrap();
        let sets = r.joined().iter().filter(|l| l.contains("muted true")).count();
        assert_eq!(sets, 1);
        c.audio_restore().unwrap();
        c.audio_restore().unwrap(); // second restore is a no-op
        let unmutes = r.joined().iter().filter(|l| l.contains("muted false")).count();
        assert_eq!(unmutes, 1);
    }

    #[test]
    fn media_pause_skips_apps_that_are_not_running() {
        let (c, r) = controller();
        r.reply(PGREP, "Music", Err("no process"));
        r.reply(PGREP, "Spotify", Ok("123"));
        let paused = c.media_pause();
        assert_eq!(paused, vec!["Spotify".to_string()]);
        let j = r.joined().join("\n");
        assert!(!j.contains("tell application \"Music\""), "must not launch Music");
        assert!(j.contains("tell application \"Spotify\""));
    }

    #[test]
    fn dnd_turns_off_only_if_we_turned_it_on() {
        let (c, r) = controller();
        c.dnd_disable().unwrap();
        assert!(r.calls().is_empty(), "never run the off shortcut unprompted");
        c.dnd_enable("Focus On", "Focus Off").unwrap();
        c.dnd_disable().unwrap();
        c.dnd_disable().unwrap();
        let j = r.joined();
        assert_eq!(j, vec![format!("{SHORTCUTS} run Focus On"), format!("{SHORTCUTS} run Focus Off")]);
    }

    #[test]
    fn dnd_failure_does_not_arm_the_off_switch() {
        let (c, r) = controller();
        r.reply(SHORTCUTS, "run", Err("Couldn't find shortcut"));
        assert!(c.dnd_enable("Nope", "Off").is_err());
        c.dnd_disable().unwrap();
        assert_eq!(r.calls().len(), 1);
    }

    #[test]
    fn dnd_rejects_option_like_names() {
        let (c, r) = controller();
        assert!(c.dnd_enable("--help", "Off").is_err());
        assert!(r.calls().is_empty());
    }

    #[test]
    fn lists_shortcuts_and_running_apps_cleanly() {
        let (c, r) = controller();
        r.reply(SHORTCUTS, "list", Ok("Focus On\n\nFocus Off\n"));
        assert_eq!(c.shortcuts_list().unwrap(), vec!["Focus On", "Focus Off"]);
        r.reply(OSASCRIPT, "background only", Ok("Safari, Finder, Telegram, FocusFlow, Notes, Safari"));
        assert_eq!(c.apps_running().unwrap(), vec!["Notes", "Safari", "Telegram"]);
    }

    #[test]
    fn release_all_restores_audio_and_dnd() {
        let (c, r) = controller();
        r.reply(OSASCRIPT, "get volume settings", Ok("output volume:40, output muted:false"));
        c.audio_silence().unwrap();
        c.dnd_enable("On", "Off").unwrap();
        c.release_all();
        let j = r.joined().join("\n");
        assert!(j.contains("muted false"));
        assert!(j.ends_with("run Off"));
    }

    #[test]
    fn system_runner_times_out_instead_of_hanging() {
        let runner = SystemRunner { timeout: Duration::from_millis(150) };
        let err = runner.run("/bin/sleep", &["5".into()]).unwrap_err();
        assert!(err.contains("timed out"));
    }

    #[test]
    fn system_runner_reports_failure_and_success() {
        let runner = SystemRunner::default();
        assert_eq!(runner.run("/bin/echo", &["hi".into()]).unwrap(), "hi");
        assert!(runner.run("/usr/bin/false", &[]).is_err());
        assert!(runner.run("/nonexistent/binary", &[]).is_err());
    }

    #[test]
    fn background_sounds_run_the_on_shortcut_then_the_remembered_off_one() {
        let (c, r) = controller();
        c.bgsounds_enable("Sounds On", "Sounds Off").unwrap();
        c.bgsounds_disable().unwrap();
        c.bgsounds_disable().unwrap(); // second call: nothing to undo
        assert_eq!(r.joined(), vec!["/usr/bin/shortcuts run Sounds On", "/usr/bin/shortcuts run Sounds Off"]);
    }

    #[test]
    fn background_sounds_failure_leaves_nothing_to_undo() {
        let (c, r) = controller();
        r.reply(SHORTCUTS, "run Sounds On", Err("Couldn't find shortcut"));
        assert!(c.bgsounds_enable("Sounds On", "Sounds Off").is_err());
        c.bgsounds_disable().unwrap();
        assert_eq!(r.calls().len(), 1);
    }

    #[test]
    fn background_sounds_reject_option_like_shortcut_names() {
        let (c, r) = controller();
        assert!(c.bgsounds_enable("-x", "Off").is_err());
        assert!(c.bgsounds_enable("On", "").is_err());
        assert!(r.calls().is_empty());
    }

    #[test]
    fn release_all_turns_background_sounds_off() {
        let (c, r) = controller();
        c.bgsounds_enable("On", "Off").unwrap();
        c.release_all();
        assert!(r.joined().last().unwrap().ends_with("run Off"));
    }
}
