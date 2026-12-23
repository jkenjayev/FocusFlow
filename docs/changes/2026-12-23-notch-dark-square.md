# Dark square behind the notch island

## What
The theme background on `<html>` now applies to phones only (`html[data-platform='mobile']`).

## Why
The iOS port (2026-12-11) added `html { background: var(--bg); }` to hide white on iPhone overscroll. All windows share `styles.css`. The notch island and the menu-bar popover are transparent windows that clear only `<body>`, so the `<html>` colour filled the whole native window: a dark square under the notch, and dark corners around the popover.

## How to test
- `npm test` (`src/ui/styles.test.ts`: no `<html>` background outside phones; both bodies stay transparent).
- Manual, macOS: with the notch island on, only the pill is visible and the windows below show around it. Open the menu-bar popover: its rounded corners show what is behind it.
- Manual, iPhone: pull the page past its end; no white shows.

## Rollback
Revert the commit. Files: `src/styles.css`, `src/ui/styles.test.ts`.
