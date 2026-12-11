# Android fixes from device testing (Galaxy A23)

## What
- Blur (`backdrop-filter`) is turned off on phones, and cards, the tab bar and the status strip use solid surfaces.
- The phone page no longer slides sideways: `.content` uses `overflow-x: hidden`, and the focus glow is clipped.
- The Dashboard's "Today's goal" and "Focus quality" cards stack on phones (`.grid.cols-2.pair`). KPI values no longer wrap.

## Why
A screen recording from a Galaxy A23 showed three problems:
- White patches that did not repaint over the quotes list. Android WebView on Mali GPUs mishandles many blurred layers (every card had one).
- The Focus screen sliding sideways, because its glow is 120% of the screen width.
- Cramped side-by-side Dashboard cards: streak text cut off, "1h / 30m" wrapping, an empty area under the ring.

## How to test
- `npx vitest run`: `styles.test.ts` covers all three rules.
- Install the debug APK on a phone. Quotes shows no patches, the Focus screen does not scroll sideways, and the Dashboard shows one card per row.

## Rollback
Revert the commit.
