# 2026-11-28: Calendar sync (Mac Calendar, Google, iCloud, Exchange)

## What
- Settings > Calendar switch: asks macOS for calendar access, then
  - shows the next event in the menu-bar popover ("Standup · in 12 min"), highlighted inside a warning window (default 10 min) and flagged "Focus runs into it" when the running (or about-to-start) focus block would still be on when the event starts;
  - optionally writes each finished focus block to a calendar you choose (title from the block goal; early stops marked; breaks never).
- Pick which calendars to read (all by default) and how early to highlight (Never, 5, 10, 15, 30 min).
- Rust `calendar.rs` (EventKit), commands `calendar_status/request_access/list/upcoming/log`, `CalendarPort`, `CalendarSync` (queue, retry, dedupe), `core/calendar.ts` (pure rules), `CalendarRows` settings UI.
- Info.plist usage descriptions for calendar access. See ADR 0006.

## Why
Focus blocks belong on the calendar, and a meeting should never ambush a focus block. EventKit covers the Mac default calendar and Google through one permission with no tokens.

## How to test
1. Settings > Calendar > on. Allow the macOS prompt. Calendars from every account appear.
2. Pick a calendar under "Write finished focus blocks"; finish (or stop after a minute) a focus block: an event "Focus: <goal>" appears in Calendar.app/Google within a minute.
3. Create a meeting 20 minutes from now, start a 25-minute focus block, open the popover: "Focus runs into it".
4. Google: System Settings > Internet Accounts > Google > Calendars on; the calendar appears in the list.
5. `npm test`, `cd src-tauri && cargo test`.

## Rollback
Turn the switch off (stops all reads and writes). To remove the feature, revert this commit; events already written stay in the calendar (delete them by hand). No data format changed.

## Fix after first install: the permission prompt never appeared
The app is signed with the hardened runtime. macOS then requires the entitlement `com.apple.security.personal-information.calendars` before it will even show the calendar prompt (tccd log: "requires entitlement ... but it is missing"; result: "Calendar access has not been allowed yet"). Added `src-tauri/Entitlements.plist` (calendars, plus `com.apple.security.automation.apple-events`, which the same log showed missing for pausing Music/Spotify and hiding apps) and referenced it from `tauri.conf.json`. A Rust test guards both.

## Risks
- The EventKit layer was not run against a real calendar in this session. First real use is the test.
- Permission may be requested again after an app update (ad-hoc signature).
- Events the app wrote are ordinary events: deleting a focus block in the app does not delete its calendar event.
- Meeting titles are shown in the popover only; they are not stored or synced.
