# ADR 0013: The phone app is built around putting the phone down

Status: accepted - Date: 2026-12-22

## Context
The phone app was the desktop app in a narrow column: six tabs, a History about eight screens long, and none of the things only a phone can do. A phone is also the main distraction, so the best thing it can do for focus is lie on the table.

## Decisions
1. **Face down starts, picked up pauses.** The decision is split in two: `FaceDownLogic.kt` (pure) turns motion samples into "down" or "up", `src/core/faceDown.ts` (pure) decides what that means for the timer. Breaks ignore it. Laying the phone down starts a block only while the Focus screen is open; picking it up always pauses a running block.
2. **Stillness, not only orientation.** A phone held above your face in bed also points its screen down. So it must lie still: 0.7 s if the proximity sensor is covered, 1.5 s and much stiller if not (several phones have no real proximity sensor).
3. **Awake while face down, only then.** The sensor listens while the app is on screen or the phone already lies down. While a phase runs face down, a partial and a proximity wake lock (the one used in phone calls: dark screen) are held, with a timeout just after the end of the phase.
4. **Do Not Disturb must never get stuck.** The app sets priority mode only if it was off, remembers that it did, and lifts it on pause, end, app start, from the timer service, and by an alarm if the app was killed. The end alert may pass through it.
5. **Sounds are generated** (`src/core/noise.ts`) and played with Web Audio: no files, no licences, no network. The audio engine is suspended when nothing plays.
6. **The screen is the progress bar.** The time is drawn twice, dark on the page and white inside the colour, and one CSS variable moves the edge once a second. No blur and no endless animation, because of the Galaxy A23 findings (2026-12-11).
7. **Phone-only abilities are ports** (`posture`, `ambience`, `silence`) with do-nothing versions on the desktop. They are device settings and are not synced.

## Consequences
- iPhone gets the screens and the sounds, but not face-down (the Swift sensor part is not written) nor Do Not Disturb (Apple does not allow it).
- Laying the phone down costs battery: the processor stays awake for the block.
- The wobble limits were chosen by reasoning and tested with simulated sensors; real phones may need tuning.
