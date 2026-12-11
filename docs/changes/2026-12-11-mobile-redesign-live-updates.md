# Phone redesign, Android Live Update, widget fixes

## What
- **Android Live Update** (Android 16+, API 36). The running-timer notification is now a promoted `Notification.ProgressStyle`. It shows the whole focus cycle as coloured segments (focus, short breaks, long break) with a tracker at "now", a live countdown, Pause/Resume and Skip buttons, a status-bar chip with the minutes left (`setShortCriticalText`), and public lock-screen visibility. Android 15 and older get the same countdown and buttons with a plain progress bar.
- **Notification buttons**: `TimerActionReceiver` (not exported) receives the press. `TimerPlugin.emit` hands it to the web app as the plugin event `timer:action`, and `android.ts` takes only `toggle` and `skip`. Firm breaks send empty labels, so the buttons are left out.
- **Phone focus screen** (`src/ui/MobileFocusView.tsx`), phones only; desktop `FocusView` is unchanged:
  - greeting header with a daily-goal ring
  - a hero ring with the clock and "Ends at HH:MM"
  - a cycle dot row
  - the block goal under the clock
  - an 84 px play button flanked by 56 px reset and skip
  - one stats strip
  - the quote and cycle goal below
  - haptics through `navigator.vibrate`, and dimming of the non-timer parts while a block runs
- **Safe areas**: the app is drawn edge to edge and Android's WebView does not fill in `env(safe-area-inset-*)`, so content scrolled under the status bar. The new `timer|insets` command returns the bar heights. `applySafeArea` sets `--safe-top` and `--safe-bottom`. A frosted scrim covers the status bar, and the tab bar is now frosted with an active pill.
- **Settings footer** says "Android" instead of "Browser preview" on phones.
- **Widgets**:
  - Android Today: numbers and chips are one vertically centred block (no dead gap), and long chips ellipsize.
  - macOS: no stray ring dot at 0 %, chips fall back to shorter forms, the empty chart shows "Start your first session", and the footer no longer overflows.
- **16 KB pages**: `build.rs` links Android libraries with `max-page-size=16384`, which removes the "isn't 16 KB compatible" dialog.
- `VIBRATE` permission added.

## Why
The phone screen was a shrunk desktop layout. Android had no Live Activity equivalent wired up. Widgets broke on long text and empty data. The app started in page-size compatibility mode.

## How to test
1. `npx tsc --noEmit && npx vitest run`
2. `npx tauri android build --debug --apk --target aarch64`, then `adb install -r` the universal debug APK.
3. Grant notifications, start a block, and pull down the shade: you should see the segmented bar with Pause and Skip. Press Pause in the notification: the app pauses.
4. Lock the device (with a screen lock set): the Live Update shows on the lock screen. Leave the app: the status-bar chip shows the minutes left (Android 16+ with Live Updates enabled).
5. Check `llvm-readelf -lW libfocusflow_lib.so | grep LOAD`: the alignment is `0x4000`.

## Rollback
Revert the commit. There is no data migration. The notification channel id is unchanged.
