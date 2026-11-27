//! End-of-phase signals through macOS itself: `afplay` for the system sounds and `say` for
//! spoken announcements. Native playback keeps working while the window is hidden
//! (a WebView may suspend audio there), and the names are checked against an allowlist.

use crate::focus::Runner;

pub const AFPLAY: &str = "/usr/bin/afplay";
pub const SAY: &str = "/usr/bin/say";
const SOUND_DIR: &str = "/System/Library/Sounds";

/// Sounds that ship with every macOS version.
pub const SOUNDS: &[&str] = &[
    "Basso", "Blow", "Bottle", "Frog", "Funk", "Glass", "Hero", "Morse", "Ping", "Pop", "Purr",
    "Sosumi", "Submarine", "Tink",
];

pub fn sound_path(name: &str) -> Result<String, String> {
    if SOUNDS.contains(&name) {
        Ok(format!("{SOUND_DIR}/{name}.aiff"))
    } else {
        Err("unknown sound".into())
    }
}

/// `afplay -v` takes a multiplier where 1.0 is the file's own level.
pub fn afplay_args(name: &str, volume_percent: u8) -> Result<Vec<String>, String> {
    let path = sound_path(name)?;
    let v = f32::from(volume_percent.min(100)) / 100.0;
    Ok(vec!["-v".into(), format!("{v:.2}"), path])
}

/// Spoken text comes from our own UI, but is still validated: short, single line, not an option.
pub fn validate_speech(text: &str) -> Result<String, String> {
    let t = text.trim();
    if t.is_empty() || t.len() > 160 || t.starts_with('-') || t.chars().any(|c| c.is_control()) {
        return Err("invalid speech text".into());
    }
    Ok(t.to_string())
}

pub struct SoundController<R: Runner> {
    runner: R,
}

impl<R: Runner> SoundController<R> {
    pub fn new(runner: R) -> Self {
        Self { runner }
    }

    /// Plays a system sound and returns when it has finished. Volume 0 is silence: nothing runs.
    pub fn play(&self, name: &str, volume_percent: u8) -> Result<(), String> {
        let args = afplay_args(name, volume_percent)?;
        if volume_percent == 0 {
            return Ok(());
        }
        self.runner.run(AFPLAY, &args).map(|_| ())
    }

    pub fn say(&self, text: &str, volume_percent: u8) -> Result<(), String> {
        let t = validate_speech(text)?;
        if volume_percent == 0 {
            return Ok(());
        }
        self.runner.run(SAY, &[t]).map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    #[derive(Default)]
    struct Fake(Mutex<Vec<(String, Vec<String>)>>);
    impl Runner for Arc<Fake> {
        fn run(&self, program: &str, args: &[String]) -> Result<String, String> {
            self.0.lock().unwrap().push((program.into(), args.to_vec()));
            Ok(String::new())
        }
    }

    #[test]
    fn only_known_sounds_resolve() {
        assert_eq!(sound_path("Hero").unwrap(), "/System/Library/Sounds/Hero.aiff");
        for bad in ["", "../../etc/passwd", "hero", "Hero.aiff", "Hero; rm", "none"] {
            assert!(sound_path(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn volume_maps_to_a_multiplier_and_clamps() {
        assert_eq!(afplay_args("Glass", 70).unwrap()[1], "0.70");
        assert_eq!(afplay_args("Glass", 100).unwrap()[1], "1.00");
        assert_eq!(afplay_args("Glass", 250).unwrap()[1], "1.00");
        assert_eq!(afplay_args("Glass", 0).unwrap()[1], "0.00");
    }

    #[test]
    fn plays_through_afplay_with_the_right_arguments() {
        let r = Arc::new(Fake::default());
        SoundController::new(r.clone()).play("Submarine", 50).unwrap();
        let calls = r.0.lock().unwrap().clone();
        assert_eq!(calls, vec![(AFPLAY.to_string(), vec!["-v".into(), "0.50".into(), "/System/Library/Sounds/Submarine.aiff".into()])]);
    }

    #[test]
    fn volume_zero_runs_nothing() {
        let r = Arc::new(Fake::default());
        let c = SoundController::new(r.clone());
        c.play("Hero", 0).unwrap();
        c.say("Break over", 0).unwrap();
        assert!(r.0.lock().unwrap().is_empty());
    }

    #[test]
    fn unknown_sound_is_rejected_before_running_anything() {
        let r = Arc::new(Fake::default());
        assert!(SoundController::new(r.clone()).play("Nope", 80).is_err());
        assert!(r.0.lock().unwrap().is_empty());
    }

    #[test]
    fn speech_is_validated_and_passed_as_a_single_argument() {
        let r = Arc::new(Fake::default());
        let c = SoundController::new(r.clone());
        c.say("  Focus complete. Time for a break.  ", 60).unwrap();
        assert_eq!(r.0.lock().unwrap()[0], (SAY.to_string(), vec!["Focus complete. Time for a break.".to_string()]));
        for bad in ["", "-v Alex hi", "line\nbreak", &"x".repeat(161)] {
            assert!(c.say(bad, 60).is_err(), "{bad:?}");
        }
    }
}
