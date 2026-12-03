# Start break button, and no more restarts during YouTube ads

## What
1. **Start break** button in the expanded notch panel and in the menu-bar popover. It ends the running or paused focus early, records it as completed with the time actually spent, and starts the break at once. Shown only during a focus phase (not idle, not on a break, not in firm break mode). New action id `break` (engine `startBreakNow`, controller `startBreak`, allowed in `island.rs` and `popover.rs`). Texts in EN/RU/UZ.
2. **Background YouTube no longer starts over after a while.** The page now reports when an ad is showing (`&a=1`). During an ad it only pushes playback: no seek, no reload, and the supervisor waits `AD_GRACE_SECS` (240 s) before re-creating the window. The place of the real video is kept separately (`content_pos`), so a restart or reload resumes there, not at the ad's position (0).

## Why
`player.log` showed the music restarting every 30-45 s: pre-roll ads (`d=6`, `d=15`, `d=95`, `dq=...1...` = ad showing) stalled at `p=0`, the page reloaded at 16 s and the supervisor re-created the window at 30 s. Each reload fetched another ad, and the resume position was the ad's 0, so the track began again from the start.

## How to test
- `npm test` and `cargo test --lib` (engine `startBreakNow` cases, controller `break` action, island/popover buttons and translations, page-script ad cases, supervisor `verdict` with ads, `a=1` parsing, `break` in both Rust allowlists).
- Manual: start focus, open the notch or popover, press Start break: a break starts and today's session count goes up by one. Play background YouTube for 10+ minutes; `~/Library/Logs/FocusFlow/player.log` should show `ad=1` lines without a `RESTART` before 240 s, and a RESTART line shows `pos=` of the music, not 0.

## Risks
- An ad that never starts now holds the music silent for up to 4 minutes before recovery (chosen on purpose; `AD_GRACE_SECS` / `AD_GIVE_UP_MS`).
- The ad flag relies on YouTube's `ad-showing` class on `#movie_player`; if YouTube renames it the old behaviour returns.
- Not verified by listening to hours of real playback.

## Rollback
Revert the commit. Files: `src/core/engine.ts`, `src/app/controller.ts`, `src/ui/IslandView.tsx`, `src/ui/PopoverView.tsx`, `src/i18n/messages/windows.ts`, `src/styles.css`, `src-tauri/src/{player.rs,player_page.js,island.rs,popover.rs}` and their tests. No data migration.
