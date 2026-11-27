//! What a click on the menu-bar timer does.
//!
//! Popover (default): one finger (click or tap) opens the screen, resuming a paused timer first; the
//! classic menu stays on the secondary click (two-finger tap/click, Ctrl-click).
//! Quick (opt-in): one finger (primary click / tap) starts, resumes or pauses the timer without
//! opening anything; two fingers (a trackpad two-finger tap or click is macOS's secondary click,
//! also Ctrl-click) open the screen (popover).
//!

use std::sync::Mutex;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum ClickMode {
    Quick,
    #[default]
    Popover,
}

impl ClickMode {
    pub fn parse(s: &str) -> Result<ClickMode, String> {
        match s {
            "quick" => Ok(ClickMode::Quick),
            "popover" => Ok(ClickMode::Popover),
            _ => Err("invalid click mode".into()),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Button {
    Primary,
    Secondary,
    Other,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Action {
    /// Tell the app to start / resume / pause (it decides which).
    ToggleTimer,
    OpenPopover,
    /// Resume a paused timer, then open the popover so it shows the running countdown.
    OpenPopoverResuming,
    /// Let the system do its thing (e.g. show the classic menu).
    Nothing,
}

pub fn decide(mode: ClickMode, button: Button, paused: bool) -> Action {
    match (mode, button) {
        (ClickMode::Quick, Button::Primary) => Action::ToggleTimer,
        (ClickMode::Quick, Button::Secondary) => Action::OpenPopover,
        (ClickMode::Popover, Button::Primary) if paused => Action::OpenPopoverResuming,
        (ClickMode::Popover, Button::Primary) => Action::OpenPopover,
        _ => Action::Nothing,
    }
}

/// Whether the classic menu is attached to the item. In Quick mode it is not, otherwise macOS
/// would show it on the two-finger click instead of letting us open the screen.
pub fn menu_attached(mode: ClickMode) -> bool {
    mode == ClickMode::Popover
}

/// Reads the saved choice (device.json -> settings.menuBarClick). Default: popover.
pub fn mode_from_json(json: &str) -> ClickMode {
    serde_json::from_str::<serde_json::Value>(json)
        .ok()
        .and_then(|v| v.pointer("/settings/menuBarClick").and_then(|m| m.as_str()).and_then(|m| ClickMode::parse(m).ok()))
        .unwrap_or_default()
}

#[derive(Default)]
pub struct TrayState {
    pub mode: Mutex<ClickMode>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quick_mode_one_finger_toggles_two_fingers_open_the_screen() {
        for paused in [false, true] {
            assert_eq!(decide(ClickMode::Quick, Button::Primary, paused), Action::ToggleTimer);
            assert_eq!(decide(ClickMode::Quick, Button::Secondary, paused), Action::OpenPopover);
            assert_eq!(decide(ClickMode::Quick, Button::Other, paused), Action::Nothing);
        }
    }

    #[test]
    fn popover_mode_one_finger_opens_and_resumes_a_paused_timer() {
        assert_eq!(decide(ClickMode::Popover, Button::Primary, true), Action::OpenPopoverResuming);
        assert_eq!(decide(ClickMode::Popover, Button::Primary, false), Action::OpenPopover);
        assert_eq!(decide(ClickMode::Popover, Button::Secondary, true), Action::Nothing);
        assert_eq!(decide(ClickMode::Popover, Button::Other, false), Action::Nothing);
    }

    #[test]
    fn only_popover_mode_keeps_the_classic_menu() {
        assert!(!menu_attached(ClickMode::Quick));
        assert!(menu_attached(ClickMode::Popover));
    }

    #[test]
    fn the_default_mode_opens_the_screen_and_keeps_the_classic_menu() {
        assert_eq!(ClickMode::default(), ClickMode::Popover);
        assert!(menu_attached(ClickMode::default()));
    }

    #[test]
    fn parses_only_known_modes() {
        assert_eq!(ClickMode::parse("quick"), Ok(ClickMode::Quick));
        assert_eq!(ClickMode::parse("popover"), Ok(ClickMode::Popover));
        for bad in ["", "Quick", "menu", "quick "] {
            assert!(ClickMode::parse(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn saved_choice_is_read_with_a_popover_default() {
        assert_eq!(mode_from_json(""), ClickMode::Popover);
        assert_eq!(mode_from_json("not json"), ClickMode::Popover);
        assert_eq!(mode_from_json(r#"{"settings":{}}"#), ClickMode::Popover);
        assert_eq!(mode_from_json(r#"{"settings":{"menuBarClick":"bogus"}}"#), ClickMode::Popover);
        assert_eq!(mode_from_json(r#"{"settings":{"menuBarClick":"popover"}}"#), ClickMode::Popover);
        assert_eq!(mode_from_json(r#"{"settings":{"menuBarClick":"quick"}}"#), ClickMode::Quick);
    }
}
