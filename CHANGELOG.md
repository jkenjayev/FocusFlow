# Changelog

## [Unreleased]
### Added
- Put it down to focus (Android): lay the phone face down on the Focus screen and the block starts, pick it up and it pauses. The screen stays dark in between. It can be switched off in Settings, While you focus.
- New phone Focus screen: the whole screen is colour that drains with the time and stays level when you tilt the phone. While a block runs the tab bar steps aside (a button brings it back).
- Phone: focus sounds (rain, brown noise, white noise) made on the device, so they work offline.
- Android: "Silence notifications" turns Do Not Disturb on for the block and off when it pauses or ends, also if the app was closed meanwhile.
- Phone: full-screen breaks with a breathing guide, and a summary after each block: today's progress, tick the to-do, choose the next one.
- To-do checklist: a new To-do tab to add, tick, edit and delete items. Any item can be made the cycle goal or the block goal, there or with "From to-do" next to the goal fields on the Focus screen. The list syncs through Notion.
- iOS app: the phone redesign, a Live Activity on the lock screen and in the Dynamic Island (live countdown, progress, Pause/Resume and Skip right from the lock screen on iOS 17+), and the Timer, Today and Dashboard home-screen widgets. The Notion token is kept in the iOS Keychain.
- Android Live Update (Android 16+): the running timer shows on the lock screen and in the shade as the whole focus cycle in coloured segments, with a live countdown, Pause/Resume and Skip buttons, and a status-bar chip with the minutes left. Older Android gets the countdown, a progress bar and the same buttons.
- New phone focus screen: a large ring with "Ends at", the block goal under the clock, big thumb-reach controls, today's numbers in one strip, haptics, and a calmer screen while a block runs.
- "Start break" button in the notch panel and the popover: ends the running focus early (counted as completed, with the time spent) and starts the break at once.

### Changed
- Phone: four tabs instead of six. Progress holds the overview and a history with one line per day; Settings is a short list that shows what each part is set to, and holds the quotes. The Back button closes what is open.

### Fixed
- macOS: no more dark square behind the notch island and the menu-bar popover (the page background added for iPhone overscroll also filled these transparent windows).
- Notion and Obsidian sync no longer runs non-stop: every sync used to start the next one about 3 seconds later. It now runs after a change, on the schedule, at launch, when back online, or when you press Sync now. A change made while a sync is running is sent right after it.
- Goals chosen during a long break are kept for the next cycle (they were wiped when the break ended), and the old cycle's goals are cleared even if the long break ends while the app is closed.
- Android phones: no more white patches over lists (blur is off on phones), the Focus screen no longer slides sideways, and the Dashboard stacks its goal and quality cards instead of squeezing them.
- Timer widgets (Android and macOS): a long goal is cut off with "…" inside the ring instead of running past it.
- macOS: Background Sounds stay on while a focus block is paused (they used to switch off and on again). They still turn off for the break.
- macOS: the calendar list is no longer empty after access is granted (one long-lived EventKit store that is refreshed before reads, with a retry).
- Android: content no longer scrolls under the status bar (real safe-area insets, frosted bar). The tab bar is frosted with an active pill, and Settings says "Android" instead of "Browser preview".
- Android: no more "isn't 16 KB compatible" dialog (native library aligned to 16 KB pages).
- Android Today widget: no dead gap between the numbers and the chips; long chips are cut off with "…" instead of overflowing.
- macOS widgets: no stray dot on an empty ring, chips and the footer fit in every language, and the empty week chart says "Start your first session".
- The notch panel grows to fit a goal line, the music row and the buttons (they were cut off at the bottom), button labels no longer wrap, and hovering the bottom row no longer closes the panel.
- The menu-bar popover no longer closes by itself while you hover it: the notch window was being re-shown every 5 s, which took focus from the popover.
- During a YouTube ad the notch and popover say "Ad playing…" and show no seek bar (clicking it used to seek the ad, which bounced back). The player log now records paused, playback rate, focus, muted and viewport (`dx`) to explain slow ads.
- Background YouTube no longer starts again from the beginning after a while: ads are no longer reloaded or restarted as if they were stalls, and a restart resumes at the music's last position, not the ad's.
- The paused notch no longer cuts off its pause mark: the pause icon now sits beside the clock on one line instead of wrapping below it.

## [0.1.1] - 2026-11-30
### Fixed
- The notch opens and closes smoothly: it opens when the cursor rests on the camera and closes when the cursor leaves the open notch or clicks elsewhere; the shape morphs instead of the window snapping, and a closed notch no longer blocks clicks.
- Background video no longer freezes after about two minutes or after a jump: YouTube now gets a normal Safari user agent (it limited streaming for a bare webview). It also recovers by itself: a real-size invisible player window, shows "Loading…" instead of a false "Now playing" when the time stops, retries a stuck jump, restarts at the same place when the page cannot recover, loops a single video, confirms "Continue watching?", and waits out a lost connection.
- Background video keeps going through breaks: its window stays above the break screen (macOS used to suspend it as "hidden"), and a watchdog restarts it if its time stops moving.
- Background video no longer stalls (animation playing, time frozen) after seeking, pausing or resuming: the hidden player window now stays on a display so macOS does not suspend it, and the un-mute loop on YouTube's helper element is gone.
- The notch island fades in and out smoothly, with a short delay, and its open panel fades before it shrinks.
- The notch island now appears on notch MacBooks: the notch is detected through macOS (`safeAreaInsets`) instead of the display name and a menu-bar height guess.
- Background YouTube music is un-muted immediately when YouTube mutes it (video events plus the app's own once-a-second check), not only from a timer that WebKit throttles in the hidden window.
- Background YouTube music no longer goes silent while the app still says it is playing: the sound is kept on through ads and playlist changes, and the popover and island say "Sound is off" if YouTube keeps muting it.
- The notch island now grows when a music row appears while it is open.
- The quote after a break appears at once, in place of the break screen, and the end-of-break sound plays over it (before, the desktop showed for a few seconds first).
- Android: the Dashboard no longer overflows the screen (it was wider than the display), segmented controls and the break-health banner are tidy, and the History filter stacks cleanly.
- History page rows: the status chip stays on one line, long goals wrap, the block title keeps its size, and the phone layout is tidy.
- Stop in Settings now really stops the focus music, also during a focus block; and a pause stays paused even if YouTube reloads the page.
- Each page of the main window keeps its own scroll position; scrolling Settings no longer scrolls Dashboard, History and the others.
- The calendar permission prompt (and the Apple Events prompt for pausing Music/Spotify and hiding apps) never appeared because the signed app lacked the entitlements macOS requires; they are now declared.
- The full-screen quote after a break no longer disappears after a few seconds: it waits for **Start focus** (or Close).
- The menu-bar popover resizes to its content, so the quote card and day summary are never cut off.

### Added
- A player log (`~/Library/Logs/FocusFlow/player.log`, no video titles) with buffer, ready and network state of the background video, for diagnosing stalls.
- Background video plays at the lowest picture quality (it is never seen), saving data and CPU.
- Setting "Hide the menu-bar icon with the notch" (off by default): hides the icon while the notch island is showing and brings it back when the island cannot show.
- A Settings (gear) button in the opened notch island.
- The video's progress bar (menu-bar popover and island) can be clicked or dragged to jump to any part of the video; arrow keys, Home and End work too.
- A progress bar for the background video in the menu-bar popover and the island (elapsed / length; "Live" for streams).
- Russian and Uzbek: the whole app and all quotes, with a Language setting (System, English, Русский, Oʻzbekcha) that is shared through Notion and Obsidian.
- Home-screen widgets on Android: timer with a live countdown ring, a today summary and a seven-day dashboard, in the app's language, light and dark. A macOS WidgetKit version (timer, today, dashboard, in a neutral glass design) is built into the app; macOS offers it when the app is signed with a developer certificate (`FOCUSFLOW_SIGN_IDENTITY`).
- "Now playing" for focus music: the video title, animated equalizer and a pause/resume button in the menu-bar popover and in the notch island.
- Calendar sync (macOS): next meeting in the popover with a warning when a focus block would run into it, and finished focus blocks written to a calendar you choose. Works with Mac Calendar, iCloud, Google and Exchange through the Mac's own accounts (no sign-in, no tokens).

## [0.1.0] - 2026-11-27
### Added
- GitHub release packaging: checksum-verified one-line Mac installer (`scripts/install.sh`, 12 offline tests) and a release assembler; fixed asset names so `releases/latest/download` always works.
- Focus music: a YouTube video or playlist plays during focus blocks (pauses for breaks, resumes next block), with volume and a "Try it now" check. macOS only.
- Background Sounds (macOS Hearing) switched on for focus and off for breaks through two Shortcuts, with in-app setup and a shortcut check.
- The current cycle step is a wide pill in the popover and on the Focus screen.
- Optimised Android release APK (arm64, armv7, x86_64) for sideloading.
- Android app (first version): phone layout, live countdown notification (native Kotlin plugin), scheduled alerts, launcher icon identical to the desktop logo; desktop-only code compiled out on phones.
- Menu-bar break overlay now covers the menu bar and Dock at screen-saver level, on every desktop and over full-screen apps, and locks app/desktop switching during breaks (Force Quit and log out stay available).
- A quote follows a skipped break too.
- Cycle goal and block goal (engine, Notion columns with automatic upgrade of older databases, History grouping/filter, Dashboard time per goal, popover/island/break screen).
- 197 quotes with a no-repeat picker, quote card and full-screen quote after a completed break, likes (merged per quote with tombstones), Quotes tab; likes sync through Notion.
- Obsidian two-way sync (note per session, daily note, liked quotes note), confined vault file access in Rust (no traversal, no symlink escape, atomic writes), native folder picker.
- Menu-bar-only app (no Dock icon by default); menu-bar click resumes a paused timer and opens the popover; optional one-finger-toggle mode.
- Skipped breaks are recorded (even if skipped instantly or before starting) and surfaced: break-health alert, KPI, 14-day chart, Focus banner, highlighted history rows, `SKIPPED` in Notion titles.
- Flexible / Firm break mode. Firm hides the skip button everywhere and blocks pause/reset during a break. Esc no longer skips; only a mouse or trackpad click does (flexible mode).
- Overlay on every monitor, placed in physical pixels, re-checked every 2 s (hot-plug), destroyed cleanly.
- Separate signals for focus-end and break-end (macOS system sounds), per-device volume, test buttons, optional spoken announcement.
- Six themes x light/dark/system.
- Menu-bar popover (always on top) with day summary, hover toolbar (close, redo cycle, open dashboard) and a menu; closes when you click elsewhere.
- Notch island (M-series MacBooks) with hover controls; floating pill option for other Macs.
- Configurable focus / short break / long break timer with cycle length, daily goal and auto-start.
- Focus protection on macOS: Do Not Disturb (Shortcuts), pause Music/Spotify, mute sound, hide or quit distracting apps.
- Full-screen break overlay on every display; menu-bar countdown; native heartbeat for exact timing while hidden.
- Dashboard (totals, streaks, goal, 14-day chart, best hours) and history with soft delete.
- Local-first Notion sync (idempotent, last-write-wins, paginated, rate-limited) and shared settings across devices.
- Notion token stored in the macOS Keychain.
- Universal macOS build (Intel + Apple Silicon) and install script.
