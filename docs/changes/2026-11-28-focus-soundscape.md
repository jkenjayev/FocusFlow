# Change: focus soundscape, wide current step, Android release APK

## What
- **Focus music (YouTube)**: paste a video or playlist link (Settings > Focus protection), volume
  slider, "Try it now", live status chip. Plays during focus, pauses for breaks, continues next block.
- **Background Sounds (macOS Hearing)**: on for focus, off for breaks, through two Shortcuts you create
  once (setup steps and "Check my shortcuts" are in Settings).
- **Cycle display**: the current step is a wide pill (popover and Focus screen); the long-break marker
  is a small square.
- **Android**: optimised release APK (arm64, 32-bit ARM, x86_64) signed with the local debug key for
  sideloading; R8 keep rules for the Kotlin plugin.

## Why
Sound is part of how people hold focus; the current step should be readable at a glance; the user wants
to install on real phones.

## How it works
See ADR 0004. Code: `src/core/youtube.ts` (link parsing), `src/app/focusEnvironment.ts`,
`src/ui/FocusSoundRows.tsx`, `src-tauri/src/player.rs`, `src-tauri/src/focus.rs` (bgsounds).

## How to test
- `npm test` (531 tests) and `cargo test --lib` in `src-tauri` (99 tests).
- Manual (macOS): Settings > Focus protection > Focus music > paste a link > Try it now: status turns
  Playing and you hear it. Start a focus block: it plays; at the break it pauses; next block continues.
- Background Sounds: create the two Shortcuts, "Check my shortcuts" shows both found, start a block.
- Android: install `share/FocusFlow-0.1.0-android.apk`; start a timer; check the countdown notification.

## Rollback
Revert the commit. Settings keys `focusMusic*` and `bgSounds*` are device-local and ignored by older
versions. Nothing in Notion or Obsidian changes.
