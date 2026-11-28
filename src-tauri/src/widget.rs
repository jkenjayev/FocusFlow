//! Feeds the macOS widgets. The widget extension is sandboxed and cannot reach the app, so the app
//! writes the small summary it needs to `widget.json` in its own data folder (the one folder the
//! widget may read) and asks WidgetKit to redraw. Only fields the widgets show are written, and
//! nothing is written or reloaded unless one of them changed.

use std::sync::Mutex;

use serde_json::{Map, Value};
use tauri::AppHandle;

/// What the widgets show. Everything else in the summary (quote id, music, ...) is left out.
const FIELDS: &[&str] = &[
    "kind", "status", "endsAt", "remainingMs", "plannedSeconds", "theme", "lang", "sessionsToday", "goal",
    "skippedToday", "cycleDone", "cycleLength", "focusMinutesToday", "streakDays", "blockGoal", "cycleGoal",
    "nextEvent", "week",
];
const MAX_TEXT_CHARS: usize = 120;
pub const FILE: &str = "widget.json";

fn clip(v: &Value) -> Value {
    match v {
        Value::String(s) => Value::String(s.chars().take(MAX_TEXT_CHARS).collect()),
        Value::Object(o) => Value::Object(o.iter().map(|(k, v)| (k.clone(), clip(v))).collect()),
        other => other.clone(),
    }
}

/// The widget's copy of the summary, as JSON text; `None` when the input is not a JSON object.
/// Keys are sorted, so equal content gives equal text.
pub fn project(summary: &str) -> Option<String> {
    let all: Value = serde_json::from_str(summary).ok()?;
    let obj = all.as_object()?;
    let mut out = Map::new();
    for k in FIELDS {
        if let Some(v) = obj.get(*k) {
            out.insert((*k).to_string(), clip(v));
        }
    }
    serde_json::to_string(&Value::Object(out)).ok()
}

static LAST: Mutex<Option<String>> = Mutex::new(None);

/// Writes the widget file and reloads the widgets, but only when the projection changed.
pub fn publish(app: &AppHandle, summary: &str) {
    let Some(text) = project(summary) else { return };
    {
        let Ok(mut last) = LAST.lock() else { return };
        if last.as_deref() == Some(text.as_str()) {
            return;
        }
        *last = Some(text.clone());
    }
    let Ok(dir) = crate::data_dir(app) else { return };
    if crate::storage::write_atomic(&dir, FILE, &text).is_ok() {
        reload();
    }
}

#[cfg(ff_widget_bridge)]
extern "C" {
    fn focusflow_reload_widgets();
}

/// Asks WidgetKit to redraw every FocusFlow widget now (a no-op when the Swift bridge was not built).
pub fn reload() {
    #[cfg(ff_widget_bridge)]
    unsafe {
        focusflow_reload_widgets();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_what_the_widgets_show() {
        let p = project(r#"{"kind":"focus","status":"running","endsAt":5,"quoteId":"q001","music":{"title":"x"},"streakDays":2,"lang":"ru"}"#).unwrap();
        let v: Value = serde_json::from_str(&p).unwrap();
        assert_eq!(v["kind"], "focus");
        assert_eq!(v["streakDays"], 2);
        assert_eq!(v["lang"], "ru");
        assert!(v.get("quoteId").is_none() && v.get("music").is_none());
    }

    #[test]
    fn equal_content_gives_equal_text_so_nothing_is_rewritten() {
        let a = project(r#"{"kind":"focus","status":"idle","quoteId":"q001"}"#).unwrap();
        let b = project(r#"{"status":"idle","quoteId":"q099","kind":"focus"}"#).unwrap();
        assert_eq!(a, b, "a changed quote must not reload the widgets");
        let c = project(r#"{"kind":"focus","status":"running"}"#).unwrap();
        assert_ne!(a, c);
    }

    #[test]
    fn long_text_is_clipped_also_inside_the_next_event() {
        let long = "x".repeat(500);
        let p = project(&format!(r#"{{"blockGoal":"{long}","nextEvent":{{"title":"{long}","startsAt":1,"endsAt":2}}}}"#)).unwrap();
        let v: Value = serde_json::from_str(&p).unwrap();
        assert_eq!(v["blockGoal"].as_str().unwrap().chars().count(), MAX_TEXT_CHARS);
        assert_eq!(v["nextEvent"]["title"].as_str().unwrap().chars().count(), MAX_TEXT_CHARS);
        assert_eq!(v["nextEvent"]["startsAt"], 1);
    }

    #[test]
    fn rejects_anything_that_is_not_a_json_object() {
        for bad in ["", "not json", "[1,2]", "42", "null", "\"x\""] {
            assert!(project(bad).is_none(), "{bad}");
        }
        assert_eq!(project("{}").as_deref(), Some("{}"));
    }

    #[test]
    fn the_week_for_the_dashboard_widget_is_kept_whole() {
        let p = project(r#"{"week":{"days":[0,10,25,0,50,25,60],"minutes":170,"sessions":7,"skipped":1,"completion":86},"quoteId":"q1"}"#).unwrap();
        let v: Value = serde_json::from_str(&p).unwrap();
        assert_eq!(v["week"]["days"], serde_json::json!([0, 10, 25, 0, 50, 25, 60]));
        assert_eq!(v["week"]["completion"], 86);
    }

    #[test]
    fn counts_characters_not_bytes() {
        let p = project(&format!(r#"{{"cycleGoal":"{}"}}"#, "é".repeat(300))).unwrap();
        let v: Value = serde_json::from_str(&p).unwrap();
        assert_eq!(v["cycleGoal"].as_str().unwrap().chars().count(), MAX_TEXT_CHARS);
    }
}
