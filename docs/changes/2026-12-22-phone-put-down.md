# Phone app rebuilt around "put it down to focus"

## What
- **Android native** (`src-tauri/gen/android/.../desktop`): `FaceDownLogic`, `FaceDownSensor`, `Silence` with `SilenceEndReceiver`; plugin commands `watchPosture`, `holdPosture`, `silenceAccess`, `silenceSettings`, `silence`; permissions `WAKE_LOCK` and `ACCESS_NOTIFICATION_POLICY`.
- **App logic**: `faceDownFocus.ts`, `soundscape.ts`, `silenceControl.ts`; ports `posture`, `ambience`, `silence`; device settings `faceDownFocus`, `ambience`, `ambienceVolume`; store fields `finished`, `menuFor`, `silence`.
- **Screens** (`src/ui/phone`, `MobileFocusView`): the draining Focus screen, breathing guide, block summary, sound sheet, Progress (overview and history), Settings as a list. `SettingsView` is split into one component per section, shared with the desktop. The desktop screens look the same, except that chart labels are now counted back from today so the last two no longer overlap.

## Why
See ADR 0013.

## How to test
- `npx vitest run` and, in `src-tauri/gen/android`, `./gradlew :app:testUniversalDebugUnitTest -x rustBuildUniversalDebug`.
- On a phone: open Focus, lay it face down on a table: a short buzz, the block runs. Pick it up: paused.
- Settings, While you focus: turn on Silence notifications, allow FocusFlow in the list that opens, go back. Start a block: Do Not Disturb is on; pause: off.
- Choose Rain, start a block, lock the phone: the sound goes on, and stops with the block.
- Emulator: `adb emu sensor set acceleration 0:0:-9.8` with `proximity 0` is face down; `0:9.6:2` with `proximity 5` is picked up.

## Checked
On an Android 15 emulator (simulated sensors): start, pause, a block ending face down, the summary, Do Not Disturb on and off, and lifted by the alarm after the app was killed; sound with the screen off. Screens at 360x640 and 390x844, light and dark, in three languages.

**Not checked:** face-down detection, battery use and sound on a real phone; iPhone.

## Rollback
Revert the commit. The new settings are ignored by older versions; no stored data changes. If a phone is left in Do Not Disturb, switch it off in the quick settings.
