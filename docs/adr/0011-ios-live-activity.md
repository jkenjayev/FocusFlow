# ADR 0011: iOS port with a Live Activity and the shared widgets

Date: 2026-12-11
Status: accepted

## Context
FocusFlow ran on macOS and Android. The user asked for the full iOS port: the running timer on the
lock screen and in the Dynamic Island (Apple's Live Activity, which the Android Live Update in
ADR 0010 copies), the home-screen widgets, and the phone redesign.

The web app (React) is shared. On Android it talks to a native Kotlin `timer` plugin (`show`, `hide`,
`widget`, `pinWidget`, `insets`, plus an `action` event for the notification buttons).

## Decision
1. **One phone platform in the web app.** iOS uses `createAndroidPlatform('ios')`: the same plugin
   commands, notifications and phone layout, with `name: 'ios'`. Android-only bits (notification
   channels) are skipped on iOS. Detection: `isIOS()` on the user agent (iPadOS counts as iOS).
2. **The same `timer` plugin, in Swift** (`src-tauri/ios-timer/`, a Swift package). `build.rs`
   links it the way Tauri plugins do (copy Tauri's Swift API next to it, then
   `tauri_utils::build::link_apple_library`). Same commands and event as Kotlin, so no web-app branches.
3. **Live Activity** (`ios-widget/FocusLiveActivity.swift`): lock screen, Dynamic Island (compact,
   minimal, expanded), Pause/Resume and Skip buttons through an App Intent (iOS 17+). The system
   animates the countdown and progress bar from `endsAt`, so the app updates the activity only on
   changes (no per-second pushes, no push server).
4. **Buttons work while the web app is suspended.** The intent runs in the app's process; the plugin
   updates the activity at once (`FocusActions.toggled`) and sends `{ id, at }` to the web app. The
   engine applies a pause/resume as of `at` (bounded to the last minute, never the future), so a
   pause counts from the press even if the web view woke up later.
5. **Widgets shared with macOS.** The three widgets (`macos-widget/`) build for iOS unchanged except
   where the data file lives: the App Group `group.com.focusflow.desktop` on iOS.
6. **Edge to edge.** The plugin sets the web view's `contentInsetAdjustmentBehavior = .never` on load
   (synchronously, or WebKit keeps a viewport 93 pt short) and the CSS pads with `--safe-top/bottom`
   from `insets`, as on Android.
7. **Simulator builds avoid `tauri ios build`** (`scripts/ios-sim.sh`): the Tauri CLI 2.12 refuses
   when the installed simulator runtime (18.6) is older than Xcode's SDK (27.2). The script builds the
   Rust library with cargo and runs `xcodebuild` with the Rust step skipped (`FF_PREBUILT_RUST=1`).

## Alternatives rejected
- **A separate iOS platform module**: would duplicate ~150 lines that are identical to Android. Rated 4/10.
- **Push-token Live Activity updates from a server**: needs APNs and a backend for something the app
  can compute locally. Rated 2/10.
- **Buttons that open the app** (`openAppWhenRun`): works without the timing fix but throws the user
  out of the lock screen. Rated 5/10.

## Consequences
- Live Activity and interactive buttons need iOS 17+ (the app itself runs on iOS 15+).
- A real device needs an Apple Developer team for signing: App Groups and Live Activities need a
  provisioning profile there (the simulator accepts ad-hoc signing).
- iOS cannot add a widget from the app: `pinWidget` reports "not requested" and the user adds it
  from the home screen.
- The Notion token is kept in the iOS Keychain (`keyring` crate, as on macOS).
