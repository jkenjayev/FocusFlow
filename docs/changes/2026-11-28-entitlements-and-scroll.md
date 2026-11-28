# 2026-11-28: Entitlements for calendar/Apple Events prompts; per-page scroll position

## What
- `src-tauri/Entitlements.plist` (calendars, Apple Events) referenced from `tauri.conf.json`. A Rust test guards both. See the "Fix after first install" section in `2026-11-28-calendar-sync.md`.
- `ScrollMemory` + `App.tsx`: the five pages share one scrolling `<main>`, so a page opened at the previous page's scroll position. Each page now remembers its own position (a page not yet visited starts at the top).

## Why
- tccd log: "service kTCCServiceCalendar requires entitlement com.apple.security.personal-information.calendars but it is missing". The hardened-runtime build never got a prompt, so the Calendar switch could not work. The same log showed Apple Events missing.
- User report: scrolling down on one page scrolled the others.

## How to test
1. Settings > Calendar > on: the macOS prompt appears; allow it. Music/Spotify pause and "hide apps" now also get their one-time macOS prompt.
2. Scroll Settings down, open Dashboard (starts at top), return to Settings (same place as before).
3. `npm test`, `cd src-tauri && cargo test`.

## Rollback
Revert the commit. Without the entitlements the prompts are denied silently again.

## Risks
- macOS may reset permissions after an update because the app is ad-hoc signed.
- The prompts themselves still have to be answered by the user.
