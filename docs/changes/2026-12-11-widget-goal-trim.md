# Widget goal line is trimmed to fit the ring

## What
- **Android Timer widget**: the goal is capped at `maxWidth="96dp"` and is single-line with `ellipsize="end"`. The phase label is capped at 112 dp. `WidgetLogic.goalLine` flattens whitespace and cuts at 28 characters with "…" (`trimLine`).
- **macOS Timer widget**: the goal is capped at 100 pt with tail truncation. `FFState.goalLine` uses the same 28-character "…" rule.
- The widget preview fixture now uses a long goal, so the cut-off shows in `scripts/preview-widget.sh` renders.

## Why
A long goal stretched the text column past the ring. On Android, `ellipsize` never applies to an unbounded `wrap_content` view, so the text ran over the ring and the widget edge.

## How to test
- `cd src-tauri/gen/android && ./gradlew :app:testUniversalDebugUnitTest`: `WidgetLogicTest` covers the trim, a goal that fits, and newline flattening.
- `bash scripts/preview-widget.sh <dir>`: the first face shows "Finish the quarterly…" inside the ring.
- Android: set a long block goal, then look at the Timer widget on the home screen.

## Rollback
Revert the commit.
