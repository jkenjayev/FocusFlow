# 2026-11-28: Quote appears instantly after a break; History rows laid out properly

## What
- **Quote without delay.** Before, a finished break destroyed its overlay, waited for the end-of-break sound (up to 8 s, plus the spoken announcement), and only then built new windows for the quote, so the bare desktop showed in between. Now:
  - the break screen is left up while the quote is prepared; the quote screen replaces it **in place** (Rust `can_swap_in_place`, event `overlay-update`; the page re-renders, no new window);
  - the end-of-break sound plays over the quote instead of before it;
  - if no full-screen quote follows (card/off, or the screen could not be shown) the break screen is hidden as before;
  - with auto-start on, the focus block begins but the quote stays until dismissed; a block the user starts later takes the quote screen down.
- **History layout.** Rows are a grid (swatch, text, status chip, delete): the status chip no longer squeezes to two lines, long goals wrap (`overflow-wrap`), the block goal title is no longer shrunk by a selector meant for the detail line, the first row under a day heading has no stray border, and on phones the chip sits under the text instead of wrapping unevenly. `styles.test.ts` guards the selector bug.

- **Phone layout (checked on the Android emulator, not guessed).** Measured in the app's web view: History, Focus, Quotes and Settings fit the screen, but the **Dashboard was 530 px wide on a 411 px screen**, cutting off cards, charts and the banner. Cause: page grid cells could grow to fit their widest child (`.page` now `minmax(0, 1fr)`, grid cells `min-width: 0`). Also: segmented controls stay on one row, the banner's button gets its own row (Focus page and Dashboard), and the History "Cycle goal" filter stacks label over dropdown on phones. `styles.test.ts` guards these rules.

## Why
User reports: the motivation screen appeared late after a break, and the History page layout was broken.

## How to test
1. Finish a break (let it run out, and also skip one) with quotes set to **Full screen**: the quote appears with no desktop flash, the chime plays over it.
2. History: rows with long goal titles, skipped breaks and interrupted blocks, at a narrow window and on the phone layout.
3. `npm test`, `cd src-tauri && cargo test`.

## Rollback
Revert the commit. No data or settings changed.

## Risks
- The History fix was found by reading the styles and was not seen on a real screen in this session; if a row still looks wrong, a screenshot pinpoints it.
- The in-place swap relies on the break windows still matching the monitors; if a monitor was plugged or unplugged mid-break the quote is built from scratch (the old behaviour).
