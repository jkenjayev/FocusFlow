# ADR 0006: Calendar sync through the Mac's own calendar store (EventKit)

Status: accepted (2026-11-28). Direction, account route and platform scope chosen by the product owner.

## Context
Users want focus blocks on their calendar and their next meeting visible while they focus. They use the Mac's default calendar and Google Calendar. FocusFlow is free and account-less, so it must not hold passwords or tokens.

## Options
1. **EventKit (chosen).** The Mac's calendar store already contains every account added in System Settings > Internet Accounts (iCloud, Google, Exchange). One integration covers all of them; the only permission is macOS's own prompt. No OAuth client, no refresh token, no Google verification screen. macOS only.
2. Direct Google OAuth. Works without adding the account to macOS and could reach Android, but needs a Google Cloud OAuth client owned by the project, stores a refresh token, and an unverified app shows a warning screen.
3. Read-only ICS link. No write path, slow refresh.

## Decision
- Rust `calendar.rs` wraps EventKit (`objc2-event-kit`). The page can only: read the permission state, trigger the prompt, list calendars, read events in a bounded window, and log one focus block. Every argument is validated in Rust (id shape, time range at most 14 days, event at most 12 hours, text flattened and truncated). Calls run on a worker thread because the permission answer arrives through the main run loop.
- Logging is idempotent: the event notes carry `FocusFlow session <uuid>`; a second attempt finds it and writes nothing. The app also keeps a small on-disk queue (`calendar-pending.json`) and retries a failed block at the next refresh, giving up after five tries so one bad block cannot block the rest.
- Only finished focus time is logged (at least one minute, early stops marked), never breaks. Nothing is logged until the user picks a writable calendar.
- Events are read for the next 24 hours from the calendars the user ticks (all by default) and re-read every five minutes or when a related setting changes. All-day events are ignored for the "next meeting" line. The popover warns when the focus block would still be running when the meeting starts.
- All calendar settings are device-only. Calendar ids and event titles are never synced to Notion.

## Consequences
- macOS only for now; Android would use its own calendar permission later (the `CalendarPort` is the seam).
- macOS 14 needs full access to read events; write-only access is reported with instructions. The system prompt appears once; because the app is ad-hoc signed, macOS may ask again after an update.
- The real EventKit calls cannot be exercised in automated tests (they need the user's calendars and permission). The pure logic, validation, queueing and UI are tested; the EventKit layer is thin and must be checked by hand.
