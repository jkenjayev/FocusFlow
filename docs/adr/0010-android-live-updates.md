# ADR 0010: Android Live Updates as the Live Activity equivalent

## Status
Accepted (2026-12-11)

## Context
On iOS, Live Activities and the Dynamic Island show a running timer on the lock screen and around the camera. Android has no Dynamic Island. Android 16 (API 36) added **Live Updates**: promoted ongoing notifications in `ProgressStyle`, with a status-bar chip, lock-screen placement and a segmented progress bar.

## Decision
- Use a promoted `Notification.ProgressStyle` on API 36+, with an `NotificationCompat` progress bar fallback below it.
- Draw the whole Pomodoro cycle as segments (`src/core/liveTrack.ts` in TS and `LiveLogic.kt` in Kotlin, both tested). It shows where you are in the day's rhythm, not just this block.
- Notification buttons go through an unexported `BroadcastReceiver` to the web engine (plugin event). We do not reimplement the timer in Kotlin.
- Redraw the tracker every 15 s. The countdown text is a system chronometer, so it needs no redraws.
- Rejected: a floating "notch" overlay (`SYSTEM_ALERT_WINDOW`). It covers other apps, needs a scary permission, is restricted by Play policy, and breaks on cutout and OEM variations. The status-bar chip is the platform's own answer.

## Consequences
- The full experience needs Android 16 and the user's notification permission. Older devices get a good fallback.
- Buttons only work while the app process lives. The foreground service keeps it alive while the timer runs.
