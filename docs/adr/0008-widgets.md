# ADR 0008: Home-screen widgets (Android) and macOS widgets

Three widgets on both platforms: **Timer** (live countdown ring), **Today** (focus time, goal ring, streak, skipped breaks, next meeting on the Mac) and **Dashboard** (the last seven days: focus time, sessions, streak, completion rate, a bar chart, today's goal). The app's summary carries a `week` object (seven daily focus minutes plus totals) for the Dashboard.

Status: Android accepted and verified on an emulator; macOS accepted by the system when the app is signed with a developer certificate, not seen on a screen (see "macOS result"). Display plus tap-to-open.

## Design (macOS)
- Neutral glass: the system's translucent material with a faint highlight and a whisper of the theme colour. Text uses the system's primary/secondary styles (so light, dark and the tinted desktop style all work); the theme colour appears only on rings, dots, bars and small symbols, marked `widgetAccentable` for the tinted style.
- Views are plain SwiftUI (`macos-widget/Content.swift`) and can be rendered to images without macOS showing a widget: `scripts/preview-widget.sh <folder>` writes light and dark contact sheets of every state in all three languages. The first version was fixed after a screenshot showed flat green blocks and overlapping text.

## Android
- Two widgets (`TimerWidget`, `TodayWidget`) drawn with `RemoteViews` from the app's own summary (the same JSON the Mac popover gets). The app pushes it through `island.update` to the Kotlin plugin, which stores it and redraws.
- The timer counts down with a system-drawn `Chronometer`, so it is exact without any update. The progress ring is refreshed every 15 s by the existing foreground service while a phase runs, and once more when it ends (the widget then says "Time's up" instead of counting below zero).
- Light and dark colours, the app's six palettes, text in the app's chosen language (resources for en/ru/uz, plurals included).
- Settings > Appearance has "Add timer widget" / "Add today widget" (`requestPinAppWidget`); the launcher asks the user to confirm.
- Pure logic (`WidgetLogic.kt`) has JVM unit tests (9). The rest was checked on the emulator.

## macOS
- A WidgetKit extension in Swift (`macos-widget/`), built by `scripts/embed-widget.sh` with `swiftc` (no Xcode project) and embedded in `FocusFlow.app/Contents/PlugIns`. macOS 14 or newer.
- Timer (small): live countdown (`Text(timerInterval:)`), phase, cycle dots, goal. Today (medium): focus time, goal ring, streak, skipped breaks, next meeting.
- The extension is sandboxed. It reads one file, `~/Library/Application Support/com.focusflow.desktop/widget.json`, through a read-only sandbox exception. The app writes it (`widget.rs`, only the fields the widgets show, only when one changed) and asks WidgetKit to redraw through a 10-line Swift bridge linked into the app (`focusflow_reload_widgets`).
- Everything is signed ad-hoc, as chosen for the first try.

### macOS result (checked on this Mac, macOS 15.8)
- Works: the extension builds for Apple Silicon and Intel, `pluginkit` lists `com.focusflow.desktop.widget` under `/Applications/FocusFlow.app`, the app writes `widget.json` with only the widget fields, and the Swift bridge links into the app.
- Does not work: macOS's widget service (`chronod`) logs "Requested to add extension, but purging instead because we shouldn't cache it" and "Ignoring restricted or unknown extension com.focusflow.desktop". With an ad-hoc signature (no Team ID) the widgets are not offered in Edit Widgets.
- Fix, approved by the owner: sign with the Apple Development certificate from their keychain (`FOCUSFLOW_SIGN_IDENTITY=<SHA-1 fingerprint> npm run build:mac`; the default stays ad-hoc). With a Team ID, chronod lists both widgets (`FocusFlowTimer`, `FocusFlowToday`), creates the extension's sandbox container and macOS launches the extension; no sandbox denials or errors were logged.
- Not checked: how the widgets look in Edit Widgets and on the desktop (no screen access), and whether other Macs accept a development-signed build (the owner's Mac does). The signature carries the certificate, which names the Apple ID; a paid Developer ID with notarisation would be the clean way to share the app widely.

## Consequences / risks
- The widgets show the app's last summary; if the app has never run they show an invitation to open it.
- macOS widget visuals could not be seen in the session that built them; only registration and logs were checked.
- A Mac without Xcode command-line tools builds the app without the widget (the script skips it) and without the instant-refresh bridge (widgets refresh on their own schedule).
