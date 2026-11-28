# 2026-11-28: Stop really stops; now-playing controls in the popover and island

## What
- **Stop works.** The Settings "Stop" button used to do nothing while a focus block was running (a test even enforced it). It now stops the music completely at any time (`stopMusic`), the block ends without a "nothing to pause" warning, and the next focus block starts the music again.
- **Pause stays paused.** The player now remembers what the user wants (`PlayerState.desired`) and re-applies it every second and on every page load. Before, the wish lived only inside the web page, so a YouTube page reload (consent, redirect, next playlist item) started playing again after a pause.
- **Now playing** card in the menu-bar popover: animated equalizer, the video title, and a round pause/resume button. The popover window already grows to fit.
- **Island:** while music plays, the status dot in the pill becomes dancing bars; the open island shows a "Now playing" row (equalizer, title, pause/resume button). The island window is taller only while a music row is shown (`EXPANDED_MUSIC`).
- The page reports the video title in the URL fragment; Rust decodes it, strips control characters, collapses whitespace and cuts it to 100 characters. The UI only ever renders it as text.
- New allowed action `music` for the popover and island (toggle pause/resume); everything else is still rejected.

## Why
User report: "stop background youtube video not working", and a request to see what is playing and control it from the popover and the island.

## How to test
1. Settings > Focus music: Try it now, then Stop: the sound ends. Start a focus block with music, press Stop in Settings: it ends too, and music returns at the next focus block.
2. Start a focus block with music, open the menu-bar popover: "Now playing" with the title; press pause, then resume (continues the same track).
3. Hover the notch island: the same row with pause/resume; the status dot is dancing bars while playing.
4. Pause, then let YouTube navigate (e.g. a playlist advances): it stays paused.
5. `npm test`, `cd src-tauri && cargo test`.

## Rollback
Revert the commit. No settings or data format changed.

## Risks
- Not seen on a real screen or with real YouTube audio in this session; the tests cover state, UI and parsing, the visual look and animation need your eye.
- YouTube changes its page often: the title comes from the page title and may be missing (the card then says "YouTube").
- The island row only shows on a Mac with a notch (or the floating island mode).
