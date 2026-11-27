# ADR 0001: Tauri 2, local-first data, Notion as the sync backend

Status: accepted · Date: 2026-11-27

## Context
One app for macOS, Windows, Linux, iOS and Android; free; no accounts; data visible on every device; OS-level control of attention (notifications, sound, apps).

## Decisions
1. **Tauri 2 + React/TypeScript.** One codebase for desktop and mobile, small binaries, native Rust where the OS must be controlled. Alternative considered: Flutter (excellent UI, but a new language and a from-scratch Notion client) and Electron (desktop only, heavy).
2. **Local-first with an outbox.** A finished session is written to disk first and queued; Notion sync is a background concern. The app is fully usable offline.
3. **Idempotent sync.** Each session has a client UUID stored in Notion (*Session ID* + a JSON *Data* column). Before creating a row the engine looks the id up, so retries and crashes never duplicate. Merge is last-write-wins on `updatedAt`; deletes are soft so they sync.
4. **Notion internal-integration token, no server.** Avoids hosting an OAuth backend and keeps the app free and account-less. Each device stores the token once.
5. **Shared vs device settings.** Rhythm, goals and sync policy sync through Notion; OS-specific settings (blocked apps, shortcut names, overlay) stay on the device and are never uploaded (tested).
6. **Notion API version pinned to 2022-06-28.** Stable and sufficient; revisit when moving to data sources.
7. **Do Not Disturb through Shortcuts.** macOS exposes no public API for Focus modes. The user creates two Shortcuts once; the app runs them.
8. **Native heartbeat.** WebKit throttles timers in hidden windows; Rust emits a 1 s pulse and `NSAppSleepDisabled` disables App Nap so the timer stays exact in the menu bar.

## Consequences / accepted risks
- The Notion token is read by the webview per request (via Keychain command). The webview loads only the local bundle under a strict CSP, and the HTTP plugin is scoped to `https://api.notion.com/*`. Moving requests fully into Rust is a possible hardening.
- Last-write-wins can drop a concurrent edit to the same record; sessions are effectively append-only, so this mainly affects deletes and settings.
- Notion allows ~3 requests/second: the client spaces requests (340 ms) and honours `Retry-After`.
- Apple notarisation and the iOS device-install limits need paid or time-limited Apple accounts.
