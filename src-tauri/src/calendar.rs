//! Calendar access through the Mac's own calendar store (EventKit). Every account the user added
//! in System Settings > Internet Accounts (iCloud, Google, Exchange, ...) shows up here, so
//! FocusFlow needs no sign-in and holds no token. The page can only ask for four things: the
//! permission state, the permission prompt, the list of calendars, upcoming events, and
//! "log one finished focus block". All input is validated here, never trusted from the page.

use serde::Serialize;

/// Never return more events than the popover could use.
pub const MAX_EVENTS: usize = 40;
const MAX_RANGE_MS: i64 = 14 * 24 * 3_600_000;
const MAX_EVENT_MS: i64 = 12 * 3_600_000;
const MAX_TITLE_CHARS: usize = 120;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CalendarInfo {
    pub id: String,
    pub title: String,
    /// The account it belongs to ("iCloud", "Google", ...).
    pub account: String,
    pub writable: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EventInfo {
    pub id: String,
    pub title: String,
    pub starts_at: i64,
    pub ends_at: i64,
    pub all_day: bool,
    pub calendar_id: String,
    pub calendar_title: String,
}

/// A calendar id from EventKit: non-empty, bounded, printable.
pub fn valid_calendar_id(id: &str) -> bool {
    !id.is_empty() && id.chars().count() <= 200 && !id.chars().any(char::is_control)
}

/// A FocusFlow session id (a UUID): used to recognise an event we already logged.
pub fn valid_uid(uid: &str) -> bool {
    !uid.is_empty() && uid.len() <= 64 && uid.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// The line written into an event's notes so a second attempt to log the same block is a no-op.
pub fn marker(uid: &str) -> String {
    format!("FocusFlow session {uid}")
}

/// Single line, no control characters, at most `max` characters.
pub fn clean_text(s: &str, max: usize) -> String {
    let flat: String = s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let collapsed = flat.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed.chars().take(max).collect()
}

pub fn check_range(from: i64, to: i64) -> Result<(i64, i64), String> {
    if from < 0 || to <= from {
        return Err("invalid time range".into());
    }
    if to - from > MAX_RANGE_MS {
        return Err("time range too long".into());
    }
    Ok((from, to))
}

pub fn check_event_times(start: i64, end: i64) -> Result<(), String> {
    if start < 0 || end <= start {
        return Err("invalid event time".into());
    }
    if end - start > MAX_EVENT_MS {
        return Err("event too long".into());
    }
    Ok(())
}

/// EKAuthorizationStatus as the page understands it. Write-only access cannot read events.
pub fn access_name(code: isize) -> &'static str {
    match code {
        0 => "notDetermined",
        1 => "restricted",
        2 => "denied",
        3 => "granted",
        4 => "writeOnly",
        _ => "unknown",
    }
}

#[cfg(target_os = "macos")]
mod mac {
    use super::*;
    use std::sync::{mpsc, Mutex};
    use std::time::Duration;

    use block2::{DynBlock, RcBlock};
    use objc2::rc::Retained;
    use objc2::runtime::{Bool, NSObjectProtocol};
    use objc2::sel;
    use objc2_event_kit::{EKCalendar, EKEntityType, EKEvent, EKEventStore, EKSpan};
    use objc2_foundation::{NSArray, NSDate, NSError, NSString};

    /// One long-lived event store, as Apple recommends. A brand-new store, made for every call and
    /// read at once from a worker thread, can answer before its accounts have loaded: access was
    /// granted, yet the calendar list came back empty. A store made before access was granted also
    /// stays empty, so it is replaced once the user says yes.
    struct Shared(Retained<EKEventStore>);
    // EventKit stores may be used from any thread; the mutex makes sure only one at a time does.
    unsafe impl Send for Shared {}

    static STORE: Mutex<Option<Shared>> = Mutex::new(None);

    fn with_store<T>(f: impl FnOnce(&EKEventStore) -> T) -> Result<T, String> {
        let mut slot = STORE.lock().map_err(|e| e.to_string())?;
        let shared = slot.get_or_insert_with(|| Shared(unsafe { EKEventStore::new() }));
        unsafe { shared.0.refreshSourcesIfNecessary() };
        Ok(f(&shared.0))
    }

    /// Forget the store; the next call makes a fresh one that sees the current accounts.
    fn drop_store() {
        if let Ok(mut slot) = STORE.lock() {
            *slot = None;
        }
    }

    pub fn status() -> &'static str {
        access_name(unsafe { EKEventStore::authorizationStatusForEntityType(EKEntityType::Event).0 })
    }

    fn require_access() -> Result<(), String> {
        match status() {
            "granted" => Ok(()),
            "notDetermined" => Err("Calendar access has not been allowed yet.".into()),
            _ => Err("Calendar access is off. Allow FocusFlow in System Settings > Privacy & Security > Calendars.".into()),
        }
    }

    /// Shows the system permission prompt (once) and waits for the answer. Must not run on the
    /// main thread: the answer arrives through the main run loop.
    pub fn request_access() -> Result<bool, String> {
        let store = unsafe { EKEventStore::new() };
        let (tx, rx) = mpsc::channel::<bool>();
        let block = RcBlock::new(move |granted: Bool, _error: *mut NSError| {
            let _ = tx.send(granted.as_bool());
        });
        let ptr = &*block as *const DynBlock<dyn Fn(Bool, *mut NSError)> as *mut DynBlock<dyn Fn(Bool, *mut NSError)>;
        unsafe {
            // macOS 14 renamed the call; older systems only know the old one.
            if store.respondsToSelector(sel!(requestFullAccessToEventsWithCompletion:)) {
                store.requestFullAccessToEventsWithCompletion(ptr);
            } else {
                #[allow(deprecated)] // the only call macOS 11-13 understand
                store.requestAccessToEntityType_completion(EKEntityType::Event, ptr);
            }
        }
        let granted = rx.recv_timeout(Duration::from_secs(300)).map_err(|_| "No answer to the calendar permission prompt.".to_string())?;
        if granted {
            drop_store(); // a store made before the answer would stay empty
        }
        Ok(granted)
    }

    fn info(cal: &EKCalendar) -> CalendarInfo {
        unsafe {
            CalendarInfo {
                id: cal.calendarIdentifier().to_string(),
                title: clean_text(&cal.title().to_string(), MAX_TITLE_CHARS),
                account: cal.source().map(|s| clean_text(&s.title().to_string(), MAX_TITLE_CHARS)).unwrap_or_default(),
                writable: cal.allowsContentModifications(),
            }
        }
    }

    fn list(store: &EKEventStore) -> Vec<CalendarInfo> {
        unsafe { store.calendarsForEntityType(EKEntityType::Event) }.iter().map(|c| info(&c)).collect()
    }

    pub fn calendars() -> Result<Vec<CalendarInfo>, String> {
        require_access()?;
        let mut out = with_store(list)?;
        if out.is_empty() {
            // Access is granted but nothing came back: the store may not have loaded its accounts
            // yet. Start over with a fresh store, give it a moment, and ask once more.
            drop_store();
            std::thread::sleep(Duration::from_millis(400));
            out = with_store(list)?;
        }
        out.sort_by(|a, b| a.account.cmp(&b.account).then(a.title.cmp(&b.title)));
        Ok(out)
    }

    fn to_date(ms: i64) -> Retained<NSDate> {
        NSDate::dateWithTimeIntervalSince1970(ms as f64 / 1000.0)
    }

    fn to_ms(d: &NSDate) -> i64 {
        (d.timeIntervalSince1970() * 1000.0).round() as i64
    }

    /// `ids` empty means every calendar.
    fn selected(store: &EKEventStore, ids: &[String]) -> Option<Retained<NSArray<EKCalendar>>> {
        if ids.is_empty() {
            return None;
        }
        let found: Vec<Retained<EKCalendar>> = ids
            .iter()
            .filter(|i| valid_calendar_id(i))
            .filter_map(|i| unsafe { store.calendarWithIdentifier(&NSString::from_str(i)) })
            .collect();
        Some(NSArray::from_retained_slice(&found))
    }

    fn events_in(store: &EKEventStore, from: i64, to: i64, cals: Option<&NSArray<EKCalendar>>) -> Vec<Retained<EKEvent>> {
        unsafe {
            let pred = store.predicateForEventsWithStartDate_endDate_calendars(&to_date(from), &to_date(to), cals);
            store.eventsMatchingPredicate(&pred).iter().collect()
        }
    }

    pub fn upcoming(from: i64, to: i64, ids: &[String]) -> Result<Vec<EventInfo>, String> {
        let (from, to) = check_range(from, to)?;
        require_access()?;
        with_store(|store| upcoming_in(store, from, to, ids))
    }

    fn upcoming_in(store: &EKEventStore, from: i64, to: i64, ids: &[String]) -> Vec<EventInfo> {
        let cals = selected(store, ids);
        if !ids.is_empty() && cals.as_ref().map(|c| c.is_empty()).unwrap_or(true) {
            return vec![];
        }
        let mut out: Vec<EventInfo> = events_in(store, from, to, cals.as_deref())
            .iter()
            .map(|e| unsafe {
                let cal = e.calendar();
                EventInfo {
                    id: e.eventIdentifier().map(|s| s.to_string()).unwrap_or_default(),
                    title: clean_text(&e.title().to_string(), MAX_TITLE_CHARS),
                    starts_at: to_ms(&e.startDate()),
                    ends_at: to_ms(&e.endDate()),
                    all_day: e.isAllDay(),
                    calendar_id: cal.as_ref().map(|c| c.calendarIdentifier().to_string()).unwrap_or_default(),
                    calendar_title: cal.as_ref().map(|c| clean_text(&c.title().to_string(), MAX_TITLE_CHARS)).unwrap_or_default(),
                }
            })
            .collect();
        out.sort_by_key(|e| e.starts_at);
        out.truncate(MAX_EVENTS);
        out
    }

    /// Writes one finished focus block. Returns the event id. Logging the same `uid` again does
    /// nothing (the marker in the notes is found first), so retries never create duplicates.
    pub fn add_event(calendar_id: &str, uid: &str, title: &str, starts_at: i64, ends_at: i64) -> Result<String, String> {
        if !valid_calendar_id(calendar_id) {
            return Err("invalid calendar".into());
        }
        if !valid_uid(uid) {
            return Err("invalid session id".into());
        }
        check_event_times(starts_at, ends_at)?;
        require_access()?;
        with_store(|store| add_event_in(store, calendar_id, uid, title, starts_at, ends_at))?
    }

    fn add_event_in(store: &EKEventStore, calendar_id: &str, uid: &str, title: &str, starts_at: i64, ends_at: i64) -> Result<String, String> {
        let cal = unsafe { store.calendarWithIdentifier(&NSString::from_str(calendar_id)) }.ok_or("That calendar no longer exists.")?;
        if !unsafe { cal.allowsContentModifications() } {
            return Err("That calendar is read-only. Pick another one.".into());
        }
        let note = marker(uid);
        let only = NSArray::from_retained_slice(&[cal.clone()]);
        for e in events_in(store, starts_at - 60_000, ends_at + 60_000, Some(&only)) {
            let has = unsafe { e.notes() }.map(|n| n.to_string().contains(&note)).unwrap_or(false);
            if has {
                return Ok(unsafe { e.eventIdentifier() }.map(|s| s.to_string()).unwrap_or_default());
            }
        }
        unsafe {
            let ev = EKEvent::eventWithEventStore(store);
            ev.setTitle(Some(&NSString::from_str(&clean_text(title, MAX_TITLE_CHARS))));
            ev.setNotes(Some(&NSString::from_str(&format!("{note}\nLogged by FocusFlow"))));
            ev.setStartDate(Some(&to_date(starts_at)));
            ev.setEndDate(Some(&to_date(ends_at)));
            ev.setCalendar(Some(&cal));
            store
                .saveEvent_span_error(&ev, EKSpan::ThisEvent)
                .map_err(|e| e.localizedDescription().to_string())?;
            Ok(ev.eventIdentifier().map(|s| s.to_string()).unwrap_or_default())
        }
    }
}

#[cfg(target_os = "macos")]
pub use mac::{add_event, calendars, request_access, status, upcoming};

#[cfg(not(target_os = "macos"))]
mod other {
    use super::*;
    const NO: &str = "Calendar is only available on macOS.";
    pub fn status() -> &'static str {
        "unavailable"
    }
    pub fn request_access() -> Result<bool, String> {
        Err(NO.into())
    }
    pub fn calendars() -> Result<Vec<CalendarInfo>, String> {
        Err(NO.into())
    }
    pub fn upcoming(_: i64, _: i64, _: &[String]) -> Result<Vec<EventInfo>, String> {
        Err(NO.into())
    }
    pub fn add_event(_: &str, _: &str, _: &str, _: i64, _: i64) -> Result<String, String> {
        Err(NO.into())
    }
}

#[cfg(not(target_os = "macos"))]
pub use other::{add_event, calendars, request_access, status, upcoming};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calendar_ids_must_be_printable_and_bounded() {
        assert!(valid_calendar_id("3F2A-ID:1"));
        assert!(!valid_calendar_id(""));
        assert!(!valid_calendar_id("bad\nid"));
        assert!(!valid_calendar_id(&"x".repeat(201)));
    }

    #[test]
    fn session_ids_are_uuid_like() {
        assert!(valid_uid("0b6f2c1e-9d4a-4a52-8f10-3a7f5c2d1e99"));
        for bad in ["", "a b", "x;rm", "../x", &"a".repeat(65)] {
            assert!(!valid_uid(bad), "{bad}");
        }
    }

    #[test]
    fn the_marker_names_the_session() {
        assert_eq!(marker("abc-1"), "FocusFlow session abc-1");
    }

    #[test]
    fn titles_are_flattened_and_truncated() {
        assert_eq!(clean_text("  Focus:\n  Tenses \t drill ", 50), "Focus: Tenses drill");
        assert_eq!(clean_text("abcdef", 3), "abc");
        assert_eq!(clean_text("é".repeat(5).as_str(), 3).chars().count(), 3, "counts characters, not bytes");
    }

    #[test]
    fn ranges_are_checked() {
        assert!(check_range(0, 1000).is_ok());
        assert!(check_range(-1, 1000).is_err());
        assert!(check_range(1000, 1000).is_err());
        assert!(check_range(0, MAX_RANGE_MS).is_ok());
        assert!(check_range(0, MAX_RANGE_MS + 1).is_err());
    }

    #[test]
    fn event_times_are_checked() {
        assert!(check_event_times(1000, 2000).is_ok());
        assert!(check_event_times(2000, 1000).is_err());
        assert!(check_event_times(-5, 1000).is_err());
        assert!(check_event_times(0, MAX_EVENT_MS).is_ok());
        assert!(check_event_times(0, MAX_EVENT_MS + 1).is_err());
    }

    #[test]
    fn authorization_codes_map_to_names() {
        assert_eq!(access_name(0), "notDetermined");
        assert_eq!(access_name(1), "restricted");
        assert_eq!(access_name(2), "denied");
        assert_eq!(access_name(3), "granted");
        assert_eq!(access_name(4), "writeOnly");
        assert_eq!(access_name(99), "unknown");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn the_real_permission_state_is_readable_without_a_prompt() {
        let s = status();
        assert!(["notDetermined", "restricted", "denied", "granted", "writeOnly"].contains(&s), "{s}");
    }

    /// The app is signed with the hardened runtime: without these entitlements macOS never shows
    /// the calendar / Apple Events prompts and silently denies access (seen in the tccd log).
    #[test]
    fn the_signed_app_declares_the_entitlements_macos_requires() {
        let plist = include_str!("../Entitlements.plist");
        for key in ["com.apple.security.personal-information.calendars", "com.apple.security.automation.apple-events"] {
            let at = plist.find(key).unwrap_or_else(|| panic!("{key} missing from Entitlements.plist"));
            assert!(plist[at..].contains("<true/>"), "{key} must be true");
        }
        let conf = include_str!("../tauri.conf.json");
        assert!(conf.contains("\"entitlements\": \"Entitlements.plist\""), "tauri.conf.json must sign with Entitlements.plist");
    }

    #[test]
    fn serialises_for_the_page_in_camel_case() {
        let e = EventInfo { id: "1".into(), title: "T".into(), starts_at: 5, ends_at: 6, all_day: false, calendar_id: "c".into(), calendar_title: "Work".into() };
        let j = serde_json::to_string(&e).unwrap();
        assert!(j.contains("\"startsAt\":5") && j.contains("\"allDay\":false") && j.contains("\"calendarTitle\":\"Work\""), "{j}");
    }
}
