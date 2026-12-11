# Background Sounds through pauses; calendar list no longer empty

## What
- **Background Sounds** (macOS Hearing, run through the user's two Shortcuts) now stay on when a focus block is paused, and the on-shortcut is not run again on resume. They still turn off for a break, a reset or a skip. If the block ends while paused, or the setting is switched off during the pause, they are turned off. (`FocusEnvironment.leave({ keepBgSounds })`, used by the orchestrator's `paused` case.)
- **Calendars**: EventKit now uses one long-lived `EKEventStore` behind a mutex, calls `refreshSourcesIfNecessary` before each read, and is replaced after the user grants access. If access is granted but the list comes back empty, it retries once with a fresh store.

## Why
- The user reported that pausing turned Background Sounds off. A pause is still the same focus block.
- The user reported that access was granted but no calendars were listed. A new store was made for every call and read at once from a worker thread, so it could answer before its accounts loaded. Apple recommends one long-lived store. Signature, entitlement and usage text were checked and are correct.

## How to test
1. `npx vitest run` and `cd src-tauri && cargo test --lib`
2. Build the Mac app (`npm run build:mac:arm`), then turn on Background Sounds in Settings → Focus protection. Start a block: sounds on. Pause: they stay on. Resume: no second toggle. At the break: off.
3. Settings → Calendar, with access granted: your calendars are listed. Press **Refresh now** if an account was just added.

## Rollback
Revert the commit. No data changes.
