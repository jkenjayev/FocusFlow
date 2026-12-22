# FocusFlow

A free focus timer (Pomodoro and beyond) that protects your attention and keeps your data in **Notion**.
Starts on **macOS (Intel and Apple Silicon, one universal app)**. iOS, Android, Windows and Linux follow from the same codebase.

No email, no password, no purchase. A profile is just a title.

## What it does

- **Fully configurable rhythm** – focus length, short break, long break, how many focus blocks before the long break, daily goal, auto-start. Nothing is hard-coded. Default: 25 min focus, 5 min short break, long break (15 min) after every 4th block.
- **Quiet screen while you focus** – optionally turns on *Do Not Disturb*, pauses Music/Spotify, mutes sound, and hides or quits distracting apps (re-hidden if you reopen them).
- **Break overlay** – covers *every* monitor, including the menu bar and the Dock, on every desktop (Space) and over full-screen apps. While it is up you cannot switch apps or desktops (Cmd+Tab, three-finger swipe, Mission Control are disabled), in flexible mode too: the Skip button is the way out. Force Quit and log out always work. Covers *every* monitor (built-in and external; a display plugged in mid-break is covered too) with a countdown and a tip.
- **Flexible or Firm breaks** – *Flexible*: you may skip, but every skipped break is counted and shown prominently (health alert on the dashboard, banner on the Focus screen, highlighted in History, and a `SKIPPED` marker in the Notion row). *Firm*: the skip button does not exist anywhere (window, overlay, menu bar, notch island); pause and reset are blocked during a break. In flexible mode a break is skipped only by a mouse or trackpad click on the button: there is no keyboard shortcut (Esc does nothing).
- **Signals** – a different sound for *focus time is up* and *break time is up* (macOS system sounds, per-device volume 0-100, a Test button for each), plus an optional spoken announcement. Played natively, so they work while the window is hidden. The Mac's own volume must be above 0.
- **Cycle goal and block goal** – optional titles, e.g. cycle goal "Focus on grammar", block goal "Dynamic programming exercises, slow practice". The cycle goal is set once and cleared when the cycle ends; the block title is prefilled from the previous block. Shown on the Focus screen, popover, island and break screen, saved with every session (Notion columns *Cycle goal* / *Block goal*, Obsidian properties), History can be grouped and filtered by goal, and the Dashboard shows focus time per cycle goal and per block goal. "Redo cycle" keeps the goals.
- **To-do checklist** – a To-do tab for what you want to get done (up to 200 items, tick, edit, delete). Press **Cycle** or **Block** on an item to make it that goal, or pick it with **From to-do** next to the goal fields on the Focus screen. You tick items yourself: finishing a block does not. Syncs between devices through Notion.
- **Quotes** – 197 motivational quotes (classic attributed sayings and original lines). After a break that ran to its end you get a fresh one as a card and, by default, a full-screen quote on every display that stays until you press **Start focus** (with a ♡ Like button). The **Quotes** tab lists liked quotes and the whole library with search. Likes sync through Notion (and a *Liked quotes* note in Obsidian). A skipped break gets one too (and is still counted as skipped).
- **Focus music and Background Sounds (macOS)** – paste a YouTube video or playlist link (Settings > Focus protection) and it plays quietly in the background during focus blocks, pauses for breaks and continues next block. Or switch on the Mac's own **Background Sounds** (rain, ocean, noise) for focus only, through two Shortcuts you create once. While it plays, the menu-bar popover and the notch island show what is playing (title, animated bars) with a pause/resume button, and Settings has a Stop button that always stops it. Focus music takes priority over "Mute all sound". Some videos block playback outside YouTube and YouTube may show ads; the status chip tells you when a link will not play.
- **Languages** – English, Russian and Uzbek (Latin script). Settings > Appearance > Language; *System* follows the device. The choice is shared with your other devices through Notion and Obsidian. Everything is translated, including the quotes.
- **Widgets** – three, on Android and Mac: *Timer* (live countdown in a progress ring), *Today* (focus time, goal ring, streak, skipped breaks) and *Dashboard* (the last seven days: focus time, sessions, streak, completion and a bar chart). Android: added from Settings; tapping opens FocusFlow. Glass look on the Mac. On the Mac the widgets (macOS 14+, Edit Widgets) need the app to be signed with a developer Team ID: `FOCUSFLOW_SIGN_IDENTITY=<certificate fingerprint> npm run build:mac` (see `docs/adr/0008-widgets.md`).
- **Calendar (macOS)** – Settings > Calendar. Shows your next meeting in the menu-bar popover ("Standup · in 12 min"), highlights it shortly before, and warns *Focus runs into it* when the focus block would still be running when the meeting starts. It can also write each finished focus block (named after its goal; early stops marked; never breaks) into a calendar you choose. It uses the Mac's own calendars, so Google, iCloud and Exchange work once the account is added in System Settings > Internet Accounts: no sign-in and no token inside FocusFlow. Calendar details stay on this Mac.
- **Obsidian sync (two-way)** – pick your vault folder (Settings → Obsidian). Each session becomes a Markdown note `FocusFlow/Sessions/<day>/<time> <type> <id>.md` with YAML properties (Dataview-friendly), plus `Daily/<day>.md` and `Liked quotes.md`. Edit a goal or type `deleted: true` in a note and the app picks it up; notes from other devices (Obsidian Sync, iCloud, Git) merge in. Your own text below the properties is kept. Works together with Notion, or alone. A missing file is never treated as a deletion.
- **Menu-bar only** – no Dock icon by default (Settings → Show in the Dock). A click on the menu-bar timer opens the screen and resumes a paused timer; right-click or a two-finger tap shows the classic menu. An opt-in mode makes one finger start/resume/pause and two fingers open the screen.
- **Notch island** – a small pill around the camera notch of M-series MacBooks (14"/16" Pro, 15" Air and newer) with the phase and countdown; hover for controls. On Macs without a notch it can show as a floating pill under the menu bar (Settings → Breaks → Notch island → Always). Macs have no Dynamic Island (an iPhone feature): this is the notch equivalent.
- **Themes** – six professional palettes (Aurora, Ocean, Forest, Sunset, Rose, Graphite), each in light, dark or follow-system.
- **Dashboard** – focus time, completed sessions, short/long breaks taken, interruptions, streaks, daily goal, 14-day chart, best hours of the day.
- **Menu-bar timer + popover** – the countdown stays in the menu bar when the window is closed. Click it to open a card at the highest window level (above the break overlay and the island) with the phase, big countdown, cycle dots, a round play/pause button and today's summary (focus time, sessions vs goal, breaks taken and skipped, streak, sessions until the long break). Hover it, or click the three dots, for the toolbar: close, **redo cycle**, **open dashboard**, and a menu (open app, settings, skip, quit). In firm mode during a break, redo and skip are hidden. Right-click the menu-bar item for the classic menu.
- **Notion sync** – local-first: everything is saved on the device immediately, queued, and synced when online, after each session, on a schedule (15 min / hour / day / week) or manually. Several devices converge on the same data.

## Install on this Mac

```bash
npm install
npm run build:mac      # universal build (Intel + Apple Silicon); needs Rust, see below
npm run install:mac    # copies FocusFlow.app to /Applications and opens it
```

Requirements: Node 20+, Rust (`rustup`) with targets `aarch64-apple-darwin` and `x86_64-apple-darwin`, Xcode command line tools.

The app is **not notarised** (that needs a paid Apple Developer account). On your own Mac the install script works as is. If you copy the app to another Mac, right-click → Open the first time.

### Install from a GitHub release (other Macs, no build tools)

Once a release is published, one line installs or upgrades the app. It verifies the download against the published SHA-256 before installing:

```bash
curl -fsSL https://raw.githubusercontent.com/jkenjayev/FocusFlow/main/scripts/install.sh | bash
```

Maintainers: `npm run build:mac && npm run release:assemble` puts the zip, APK and `SHA256SUMS` in `share/release/` (nothing is published). `npm run test:install` runs the installer's offline tests. See ADR 0005.

## Connect Notion (one time per device)

1. Notion → **Settings → Connections → Develop or manage integrations** → create an **internal** integration (free). Copy its secret.
2. Create or open a Notion page → **••• → Connections** → add your integration. Copy the page link.
3. FocusFlow → **Settings → Notion & sync** → paste the link and the secret → **Connect & sync**.

FocusFlow creates two databases inside that page: *FocusFlow Sessions* and *FocusFlow Settings*. On another device, paste the **same page link** and a token: the app finds the existing databases and pulls everything.

The secret is stored in the macOS Keychain and never written to a file, a log or Notion.

## Do Not Disturb setup (macOS)

macOS has no public switch for Focus modes, so FocusFlow runs two Shortcuts you create once:
Shortcuts app → new shortcut → **Set Focus** → *Turn Do Not Disturb On* (name it `FocusFlow Focus On`), and another with *Turn Do Not Disturb Off* (`FocusFlow Focus Off`).
Settings → Focus protection → **Check my shortcuts** verifies them.

## Develop

```bash
npm run dev            # UI in a browser (uses a browser fallback for OS features)
npm run tauri dev      # full desktop app with hot reload
npm test               # TypeScript tests (Vitest)
(cd src-tauri && cargo test)   # Rust tests
npm run typecheck
```

## Architecture

```
src/core      pure logic: timer engine, scheduler, settings, stats      (no I/O)
src/sync      Notion API client, schema mapping, sync engine, scheduler (HTTP behind a port)
src/storage   key-value port + LocalStore (records + outbox)
src/platform  OS ports (focus, overlay, tray, secrets...) + Tauri/browser adapters
src/app       orchestrator, focus environment, controller (composition root)
src/ui        React screens
src-tauri     Rust: atomic storage, Keychain, focus controls, signals (afplay/say), overlay windows, notch island, tray
```

Design decisions are in [docs/adr](docs/adr). Per-change notes are in [docs/changes](docs/changes).

## Roadmap

| Phase | Platform | Notes |
|---|---|---|
| 1 ✅ | macOS Intel + Apple Silicon | this release |
| 2 | Windows, Linux (Ubuntu) | needs Windows Credential Manager / libsecret and OS-specific focus controls |
| 3 ✅ (first version) | Android | Same app and Notion sync, phone layout with a bottom tab bar, scheduled end-of-phase alerts and a live countdown notification (see below). Obsidian is not on Android yet |
| 4 | iOS | Tauri 2 mobile; iOS cannot silence other apps programmatically: uses Focus filters / Shortcuts. Installing on a real iPhone needs an Apple ID (free profile expires after 7 days) or a paid developer account |

## Known limits (honest list)

- **Notch island is untested on real notch hardware** by its author (developed on an Intel MacBook Pro without a notch). Placement, detection and sizing are unit-tested; the look on a real notch may need small tweaks. Detection is "built-in display whose menu bar is taller than classic": if the menu bar is auto-hidden, use mode *Always*.
- **Multi-monitor overlay** is unit-tested for window planning; real multi-display behaviour (mixed Retina, fullscreen apps in other Spaces) should be checked on your setup. The overlay does not cover the menu bar or Dock.
- **Firm mode cannot stop you quitting the app** (⌘Q, Force Quit). It removes every in-app way to skip.
- **Spoken announcements** use the Mac voice and follow the system volume; the signal-volume slider scales the sounds only.

## Android (first version)

Same engine, goals, quotes, dashboard, themes and Notion sync as the Mac, in a phone layout made for it (see ADR 0013).

- **Put it down to focus**: on the Focus screen, lay the phone face down to start a block; picking it up pauses it. Settings, While you focus, switches it off.
- **Do Not Disturb** during a focus block: allowed once in the system settings, lifted when the block pauses or ends.
- **Focus sounds** (rain, brown noise, white noise), made on the phone.

- **Live countdown in the status bar / notification shade / lock screen**: an ongoing notification whose countdown Android draws itself (chronometer), so it is exact even when the app is in the background. Pausing shows "paused, 22:22 left". On Android 16 it can appear as a status-bar chip (not verified, the test emulator is Android 15).
- **End-of-phase alert** scheduled with the OS, so it arrives with the app in the background.
- **Not on Android yet**: mute / app hiding, break overlay over other apps, notch island, menu bar, Obsidian sync (a phone cannot write to an arbitrary vault folder). These settings are hidden, not shown dead.
- The Notion token is kept in the app's private storage (other apps cannot read it). Hardening to the Android Keystore is planned.

Build (needs Android SDK + NDK + JDK 17 and the Rust Android targets):

```bash
export ANDROID_HOME=$HOME/Library/Android/sdk NDK_HOME=$ANDROID_HOME/ndk/<version> JAVA_HOME=$(/usr/libexec/java_home -v 17)
npx tauri android build --debug --apk --target x86_64     # emulator on an Intel Mac
npx tauri android build --debug --apk --target aarch64    # real phones (arm64)
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
```
Tip: if the APK looks far larger than expected, delete `src-tauri/gen/android/app/build` first: Gradle's incremental packaging can leave dead space in the file.
