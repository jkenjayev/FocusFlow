# 2026-11-28: YouTube music stays audible; progress bar

## What
- **Sound.** The injected page script (now `src-tauri/src/player_page.js`, tested) used to set only `video.volume`. YouTube mutes itself again after an ad, the next playlist item or an autoplay fallback, and the app kept saying "playing" (equalizer dancing) with no sound. The script now, every second, un-mutes through YouTube's own player (`unMute`, `setVolume`) as well as the video element, and reports when the sound has been muted again twice in a row.
- **Honest state.** When that happens the popover and island say "Sound is off" instead of "Now playing", and the equalizer stands still (`silent` flag from page to Rust to the summary).
- **Progress.** The page also reports whole seconds played and the video's length. The popover's Now playing card and the island's music row show a thin bar that extends as the video plays, with elapsed / length under it ("02:30 / 10:00"). A live stream has no length: it shows "Live" and the time on air. Paused keeps the bar.
- Rust parses the report with bounds (whole seconds only, at most a week, length 0 = none, position never past the length, unknown keys ignored). Three languages.

- **Island size.** Rendering the real island (headless Chrome, the app's own styles) showed the open island was too short: the Pause/Abandon row and the music card's times were clipped at the bottom. Open height 188 -> 204 pt, with music 238 -> 296 pt. "Sound is off" is amber.

## How to test
1. Settings > Focus music > Try it now with a playlist (or a video with ads). Leave it for 10+ minutes, through an ad or the next item: sound stays on. If YouTube mutes it again and again the card says "Sound is off".
2. Open the menu-bar popover or hover the island: the bar grows second by second; pause keeps it; a live stream shows "Live".
3. `npm test`, `cd src-tauri && cargo test`.

## Rollback
Revert the commit. No settings or data format changed.

## Risks
- The sound fix was tested against a simulated YouTube page, not by listening to hours of real playback. If it still goes silent after a long time, the card now says so, and the symptom can be traced from that.
- The popover and island receive the position every second while music plays (a small message, nothing is written to disk).
