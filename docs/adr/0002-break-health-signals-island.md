# ADR 0002: Break health, firm mode, native signals, notch island

Status: accepted - Date: 2026-11-27

## Decisions
1. **Every skipped break is data.** A break dismissed before it starts, skipped within seconds, or abandoned by reset is stored as `completed:false` (focus noise under 10 s is still dropped, breaks never are, otherwise skipping instantly would be a loophole). Stats expose `skippedBreaks` and `skipRate`; `assessBreakHealth` escalates wording: good, warn above 10%, alert above 30% or 3 skips in a day.
2. **Break mode is a device setting** (`flexible` | `firm`), enforced in the controller, not only in the UI, so the tray menu, overlay event and notch island cannot bypass it. Firm blocks skip, pause and reset while the current phase is a break. Old `breakOverlayAllowSkip:false` migrates to `firm`.
3. **No keyboard path to skip.** The overlay Esc handler was removed on request: skipping needs a deliberate pointer click.
4. **Signals through macOS** (`afplay` for /System/Library/Sounds, `say`) instead of WebAudio: a hidden WebView may suspend audio. Sound names are allowlisted; volume 0 runs nothing. The orchestrator restores muted sound before playing the signal and awaits it (8 s cap) before the next phase starts, so "mute during focus" never swallows the end-of-focus signal.
5. **Overlay on every monitor** by planning windows per monitor (pure, tested), placing them in physical pixels, and re-syncing from the 1 s heartbeat.
6. **Notch island** = transparent always-on-top window raised above the menu bar (NSWindow level 25 via objc2) and anchored to the top centre of the notch display; requires Tauri `macos-private-api` (makes Mac App Store distribution impossible; acceptable for a free direct-download app). Notch detection uses menu-bar height of the built-in display because `NSScreen.safeAreaInsets` would need extra bindings.
7. **Menu-bar popover** at NSPopUpMenuWindowLevel (101), above the island (25) and the break overlay (3). It shares the island's state payload (pulled on creation via `island_last_state`, pushed afterwards), accepts only an allowlist of actions (`toggle, skip, open, settings, dashboard, redo, close, quit`) and the app, not the popover, decides whether skip/redo is allowed (firm mode). A tray click right after the popover closed itself on focus loss is ignored, so one click closes it instead of reopening it.
8. **All new settings are device-local** and never synced to Notion (tested).

## Risks
- Island and multi-monitor behaviour on real notch / multi-display hardware is not verified by the author.
- Firm mode is bypassable only by quitting the app.
