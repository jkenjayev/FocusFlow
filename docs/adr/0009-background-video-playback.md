# ADR 0009: Background video playback that recovers by itself

Status: accepted (2026-11-30). Replaces "play in a hidden 2x2 window and trust the page's state".

## Problem (from the macOS log and `~/Library/Logs/FocusFlow/player.log`)
1. A window parked at (-20000, -20000), or covered by the break overlay, counts as hidden to WebKit: it suspends the video and will not resume it (`PageConsentRequired: !autoplay`).
2. The player could never buffer past about 125 s: the buffer ahead of the playhead fell one second per second to zero (a stall about two minutes in, at the same position in every run), and every seek froze with the playhead outside any buffered range. **Root cause (confirmed by experiment): the user agent.** A bare WKWebView sends no `Version/x Safari/y` part; YouTube served it limited streaming. A 480x270 window with the bare agent still starved at 125 s; the same window with a Safari user agent buffered normally (33 s, then 94 s ahead), played past 125 s, and two seeks (to 1402 s and 2211 s) arrived and kept playing, with no recovery rung used.
3. The app said "Now playing" while the position did not move, and the old watchdog skipped "seeking" states, so a seek that never arrived was never retried.

## Decision
- **A Safari user agent** (`PLAYER_USER_AGENT`): the same WebKit, named like Safari, so YouTube streams normally. This is the fix for the 125 s limit.
- **Visible but invisible.** The player is a real 16:9 window (480x270 pt, so YouTube lays out a normal player; the size alone was not the cause) on the primary display, alpha 0.01, click-through, above every window (level 1002, above the break overlay), on every Space.
- **Measure progress, not state.** The page script reports "playing" only while the position moves; a frozen or seeking video is reported as "loading".
- **A recovery ladder.** Page: nudge at 4 s, re-seek the same spot at 9 s, reload and return to the same place at 16 s. App (Rust supervisor, `verdict`): re-create the whole window at the same position and playlist item after 30 s (then 45 s, 60 s, ... up to 2 min); after six restarts without 20 s of real progress it shows an honest error and retries every 5 minutes for as long as music is wanted. Pausing on purpose is never "stuck".
- **A seek is remembered** until the video has played a second past it, so a stalled seek is repeated and survives a reload; the user ends up where they clicked.
- **The small things:** a single video loops at its end, "Continue watching?" is confirmed, offline waits without burning the ladder and recovers on `online`, a page that becomes visible again plays at once, quality is set to the lowest only when it is not already (at most every 30 s), and muted/volume are only assigned when wrong.
- **A player log** (no titles) with buffer ahead, ready/network state, visibility, seeking and the recovery rung, so a failure can be read instead of guessed.

## Consequences
- A stall now shows "Loading…" instead of a false "Now playing", and clears by itself in seconds; the worst case (no connection to YouTube) shows an error and recovers when the connection returns.
- If YouTube changes how it treats embedded webviews again, the player log (`dg` buffer, `dq` quality/state/ad/size) shows it at once, and the recovery ladder keeps the music going meanwhile.
- A 480x270 invisible window sits in the bottom-left corner; it takes no clicks.
- Not verified by listening to hours of real playback: the ladder is tested against a simulated page and the supervisor as pure functions; the log is how to check the real thing.

## Addendum (2026-12-02): ads
The log showed a loop: a pre-roll ad stalls at position 0, the page reloads at 16 s, the supervisor re-creates the window at 30 s, and every reload fetches another ad; the resume position was the ad's 0, so the track began again. Decision: the page reports an ad (`&a=1`, from `ad-showing`); during an ad it only nudges playback (no seek, no reload), the supervisor waits 240 s (`AD_GRACE_SECS`) before restarting, and restarts resume at the last position of the real video (`content_pos`), never the ad's. Cost: a dead ad can hold the music silent for up to 4 minutes.
