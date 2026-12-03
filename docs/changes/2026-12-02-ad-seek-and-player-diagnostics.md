# Ads: no seeking, "Ad playing…" label, and player diagnostics

## What
- The player status carries `ad` (the page already reported `&a=1`). While an ad shows, the app passes no position or length to the notch/popover, so no progress bar is drawn and nothing can be seeked; the label says "Ad playing…" (EN/RU/UZ) instead of flickering "Loading…" / "Now playing".
- The page script ignores `__ff.seek` during an ad (a guard if a stale click gets through).
- `player.log` gets a new `&dx=` field: `paused.rate%.focus.muted.inViewport` (1/0, rate in percent, `?` when unknown).

## Why
A screen recording and `player.log` showed a 48 s ad stuck at 3-5 s for over 80 s with a full buffer (`dg=44.4.1`). Clicking the bar seeked the ad (00:24 then back to 00:04). The cause of the crawl is not known: the old log could not tell paused from slow from unfocused. `dx` answers that on the next recording.

## How to test
- `npm test`, `cargo test --lib` (ad in the controller island state, island/popover label and no slider, seek ignored during an ad, `dx` values, `ad` in the status JSON).
- Manual: play background YouTube until an ad shows. The row says "Ad playing…" with no bar. Then read `~/Library/Logs/FocusFlow/player.log`: during the ad, `dx=` shows whether it is paused (first field 1), slowed (rate not 100), unfocused (third field 0) or off-screen (last field 0).

## Risks
- Does not fix the crawling ad; it removes the wrong seek and the confusing label, and collects evidence.
- The `ad-showing` class is YouTube's; a rename brings back the bar during ads.

## Rollback
Revert the commit. Files: `src-tauri/src/{player.rs,player_page.js}`, `src/{platform/ports.ts,core/island.ts,app/controller.ts}`, `src/ui/{Equalizer,IslandView,PopoverView}.tsx`, `src/i18n/messages/windows.ts` and tests.
