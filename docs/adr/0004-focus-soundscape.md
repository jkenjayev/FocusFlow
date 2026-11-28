# ADR 0004: Focus soundscape (YouTube link and macOS Background Sounds)

Status: accepted, 2026-11-28

## Context
Users want sound while they focus: a YouTube video or playlist of their choice, and the Mac's own
Background Sounds (System Settings > Accessibility > Audio, a.k.a. "Hearing").

## Decisions
1. **YouTube plays as a normal top-level YouTube page in a tiny off-screen window**, not in the
   IFrame API. The IFrame/embed player refuses to run from a local app origin (error 150/153) and
   many videos block embedding; the plain page works for every public video.
2. **The window has no Tauri capability**, so the remote page cannot call into the app. Navigation is
   limited to https YouTube/Google hosts. Only validated 11-character video ids and playlist ids
   ever reach a URL; the pasted text is never used as a URL.
3. **Control without a message channel**: a script injected into the page applies play/pause/volume
   from a small state object and reports `playing/paused/error` through the URL fragment, which Rust
   polls once a second and forwards as a `player-status` event. Rust sends only numbers and booleans.
4. **Pause, do not stop**, between blocks, so the next focus block continues the same track.
5. **Background Sounds use two user-made Shortcuts**, exactly like Do Not Disturb: macOS has no public
   API. Names are validated and passed as separate process arguments. The "off" shortcut is run only
   if we turned the sounds on, and also when the app quits.
6. **Music wins over "Mute all sound"**: muting the Mac would silence the music the user asked for.
7. Both are desktop-only (hidden on phones).

## Consequences
- YouTube may show ads and may change its page; the status chip shows an error when no video
  element appears within about 30 s (private, removed or region-blocked videos, cookie consent page).
- A `consent.youtube.com` redirect is reported as an error; open YouTube once in a browser to accept.
