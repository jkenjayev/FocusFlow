# 2026-11-28: Post-break quote screen stays; popover is no longer cut off

## What
- The full-screen quote shown after a break no longer closes by itself after 12 seconds. It stays until the user presses **Start focus** (now the primary button) or **Close**. `overlayShouldAutoClose` makes this rule testable; breaks keep their safety-net auto-close.
- The menu-bar popover window now follows the height of its card (`popover_fit` command, `useFitHeight` hook), so the quote card, goals and the day summary are never cut off at the bottom. The height is clamped to the screen space below the tray icon and remembered between openings.

## Why
After a break the quote vanished within seconds and left only the popover, whose fixed 500 pt window clipped the bottom ("Breaks taken" row).

## How to test
1. Settings → quotes after break = "Screen". Finish a break: the quote screen stays; "Start focus" starts the next block; "Close" only closes.
2. Settings → quotes after break = "Card": click the menu-bar timer after a break; the whole card, including the summary, is visible.
3. `npm test` and `cd src-tauri && cargo test`.

## Rollback
Revert this commit. No data or settings format changed.

## Risks
- A quote screen left open stays on top until dismissed (it is not locked: Close and Cmd-Tab still work).
- Height fitting was verified with unit tests, not yet by eye in the installed app.
