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

- **Video stalls after a seek / pause / resume (from the macOS log).** The unified log of the running app showed WebKit "Suspending silent playback after page visibility: hidden" / `beginInterruption ... EnteringBackground` over and over, then `resumeAutoplaying ... blocked with reason: PageConsentRequired: !autoplay`: the hidden player window sat at (-20000, -20000), so WebKit treated the page as hidden, suspended the video and would not restart it (YouTube starts playback from script, not an `autoplay` attribute), while the app kept showing "playing". The log also showed ~3,000 mute/un-mute flips of a second media element (an un-mute every tick made YouTube re-mute its helper element) and a volume flip-flop between `setVolume(25)` and `video.volume = 0.25`. Now: the player window is a 2 pt, almost transparent (alpha 0.01), click-through dot ON the primary display's bottom-left corner, above other windows and on every desktop, so the page counts as visible; YouTube's own muted flag is re-cleared at most every 5 s (the video's own muted/zero volume still at once); the volume is only set when YouTube's `getVolume()` differs, and `video.volume` is only touched if it is zero.
- **Notch island fades.** It fades in (0.38 s, after a 0.12 s delay) and, when it is turned off or the notch display goes away, fades out for 0.32 s before the window is removed (a pending removal is cancelled if it is wanted again). The open panel fades out (0.18 s) before the island shrinks, and its panels fade in instead of sliding.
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
