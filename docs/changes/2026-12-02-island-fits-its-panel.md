# Notch panel fits its content; hover zone follows it

## What
- The island page measures its open panel (`ResizeObserver`) and sets the open shape's height to bar + panel, kept between 204 and 360 pt (`islandOpenHeight`). It reports the height to the app with the new `island_fit` command.
- Rust stores the height (`IslandState.fitted_height`, validated by `fit_expanded_height`); the cursor watcher uses it for the open zone (`expanded_size`), falling back to the old 204 / 296 pt before the first report.
- The island window is 360 pt tall instead of 296 so the tallest panel fits (it is transparent and click-through while closed).
- Buttons in the panel no longer wrap their label (`white-space: nowrap`); the "today / breaks skipped" facts move to their own line when the row is full.

## Why
Measured with the real stylesheet in a browser (EN/RU/UZ x music x goal, 12 cases): "Start break" wrapped to two lines (row 54 px tall), and with a goal line the content needed 228 pt in a 204 pt shape and 323 pt in the 296 pt music shape. The bottom buttons were cut off, and the cursor on them sat on or past the edge of the fixed-size hover zone, so the panel closed while you were using it. After the change all 12 cases fit (largest 347 pt), nothing is clipped, and the zone has the same height as the shape.

## How to test
- `npm test` (`islandOpenHeight`, shape height and `onFit` reports with a stubbed `ResizeObserver`), `cargo test --lib` (`expanded_size`, `fit_expanded_height`).
- Manual: set a focus goal, start background music, hover the notch. The panel shows the goal, the music row and the whole button row; moving onto "Start break", "Abandon" or the gear keeps it open; moving away closes it. Repeat in Uzbek (longest labels).

## Risks
- Taller window: while the island is open it takes clicks inside its 440 x 360 pt rectangle, including the transparent part below a shorter shape. The panel closes ~220 ms after the cursor leaves the shape (+14 pt), which then makes the window click-through again.
- `ISLAND_OPEN_MIN/MAX` in `IslandView.tsx` and `EXPANDED.1 / WINDOW_SIZE.1` in `island.rs` must stay equal.

## Rollback
Revert the commit. Files: `src-tauri/src/{island.rs,desktop.rs,lib.rs}`, `src/{island.tsx,ui/IslandView.tsx,styles.css}`, `src/ui/IslandView.test.tsx`.
