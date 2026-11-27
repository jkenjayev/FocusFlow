# Skipped-break health, firm mode, signals, themes, notch island

## What
- Skipped breaks are tracked and highlighted (dashboard alert, KPI, chart, Focus banner, history, Notion title).
- Flexible / Firm break mode; Esc no longer skips.
- Overlay on every monitor with hot-plug re-sync.
- Separate focus-end / break-end signals with volume, tests and optional voice.
- Six themes with light/dark/system.
- Notch island (and floating-pill option).
- Menu-bar popover at window level 101 with summary, hover toolbar (close / redo cycle / open dashboard / menu).

## Why
Skipping breaks harms health; the app should make it visible and let the user choose to prevent it. Signals must be audible and distinguishable; the look must be customisable.

## How to test
```bash
npm run typecheck && npm test        # 267 tests
(cd src-tauri && cargo test)         # 59 tests
npm run build:mac && npm run install:mac
```
Manual (macOS):
1. Settings -> Breaks -> **Firm**. Finish a focus block: the break overlay has no Skip button; Skip/Pause/Reset are gone in the window; the menu-bar items and island do nothing. Esc does nothing.
2. Switch to **Flexible**, skip a break with the mouse: dashboard shows a red/amber break-health card, "Skipped breaks" KPI, Focus banner; History row highlighted.
3. Settings -> Signals: choose different sounds, press Test, set volume 0 (silent chip), enable spoken announcement.
4. With an external monitor attached, start a break: both screens are covered. Plug the monitor in during a break: it gets covered within about 2 s.
5. Appearance: switch themes and Light/Dark/System.
6. Click the menu-bar timer: the popover opens under it. Hover it: close, redo-cycle, dashboard and three-dots appear. Redo restarts the cycle from focus block 1; Dashboard opens the app on the Dashboard tab. Click elsewhere: it closes. In firm mode during a break, redo and skip are hidden.
7. **Notch Macs only**: island appears around the notch, hover expands it. On other Macs choose Notch island -> Always for the floating pill.

## Rollback
Previous version is in git history. Device settings written by this version are read by older builds safely (unknown keys ignored); `breakMode` falls back to flexible.
