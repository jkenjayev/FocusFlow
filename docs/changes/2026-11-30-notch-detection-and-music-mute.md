# 2026-11-30: Notch detected by macOS itself; YouTube sound fixed at the source

## What
- **Notch not shown.** The island decided "this Mac has a notch" only when the monitor's name contained "Built-in" *and* the menu bar measured at least 30 pt. On an M4 MacBook one of the two guesses failed, so no island appeared in `notch` mode. `island.rs` now asks macOS directly (`NSScreen.safeAreaInsets.top > 0`, macOS 12+) and matches that screen to Tauri's monitor by its size in points. The old name + menu-bar guess stays as a fallback (older macOS). Needs the `NSGeometry` feature of `objc2-foundation`.
- **YouTube muted again.** The page script un-muted only from a 1 s `setInterval` in a 2x2 px window parked off-screen; WebKit throttles timers there, so a mute could sit for a long time. Now:
  - the script listens to the video's `volumechange`, `play`, `playing`, `loadeddata`, `emptied` events and un-mutes at once (follows YouTube swapping the `<video>` element);
  - the Rust monitor's once-a-second `eval` (`control_script`) also calls `window.__ff.tick()`, which is not throttled;
  - the "Sound is off" flag still works (an event-fixed mute counts), and the 30 s "no video" wait is only counted by the page's own timer.
  - pause and resume (focus ends / starts, the island's pause button) now go through YouTube's own `pauseVideo`/`playVideo` instead of only the raw `<video>` element, and the sound is re-asserted right after playback starts, which is when YouTube re-applies a muted state;
  - the hidden player window has background throttling disabled, so WebKit does not slow or suspend its timers and media handling while it is a 2x2 px off-screen window;
  - Volume 0 and paused still never get un-muted.

- **Break overlay opens smoothly.** It used to appear as an empty window and then its content slid down 8 px (the `rise` animation), on top of macOS's own window-open zoom. Now: the window has the overlay's dark colour from the start, the whole overlay fades in (0.45 s, no sliding), and the system window animation is switched off for it (`setAnimationBehavior: none`). The menu bar and Dock still slide away by themselves when a break starts (a macOS animation).
- **Seekable video progress.** The progress bar in the menu-bar popover and the island can be clicked or dragged to jump to any part of the video (arrow keys move 5 s, Home/End go to the ends; screen readers get a slider with the time). While dragging it previews the spot and seeks once on release; it holds the chosen spot for 1.5 s so it does not snap back before the page reports again. Live streams (no length) cannot be moved. New Tauri command `player_seek(seconds)`; Rust bounds it to 0..=172800 and only inserts a whole number into the script; the page script seeks through YouTube's `seekTo` (or `video.currentTime`) and clamps inside the video.
- **Build.** `npm run build:mac:arm` builds the Apple-silicon-only app (the universal build needs the x86_64 Rust target); `install-mac.sh` takes that build when there is no universal one, or a path argument.

## How to test
1. `npm test`, `npm run typecheck`, `cd src-tauri && cargo test`.
2. `npm run build:mac && npm run install:mac`. Settings > Island > "Notch": the pill hugs the camera notch on a notch MacBook.
3. Open the popover or hover the island with music playing: click or drag the progress bar; the video jumps and the time follows.
4. Start focus music with a playlist that has ads; leave it 30+ minutes: sound stays on. Mute in YouTube's own player is undone within a moment.

## Rollback
Revert the commit. No settings or data format changed.

## Risks
- Sound fix is verified against a simulated page, not hours of real playback. If YouTube/WebKit blocks un-muting without a user gesture, the popover still says "Sound is off".
- `NSScreen` is read from whichever thread calls `configure` (read-only; fine in practice, AppKit prefers the main thread).
- Size-matching could mark an external display notched only if it has exactly the same point size as the built-in notch screen and the OS reports a notch (negligible).
