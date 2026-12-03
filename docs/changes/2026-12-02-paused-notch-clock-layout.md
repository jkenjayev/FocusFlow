# Paused notch: clock layout fix

## What
The right wing of the collapsed notch island now shows a pause icon (SVG) next to the countdown instead of a `⏸` text glyph. The wing is a no-wrap flex row.

## Why
The glyph was appended to the clock text. In the 38px-tall bar it wrapped under the time and was clipped by the island's `overflow: hidden`, so the pause mark sat half cut off below the clock.

## How to test
- `npm test` (new tests in `src/ui/IslandView.test.tsx`: icon present when paused, absent when running).
- Manual: start a focus session, pause it, look at the collapsed notch. Clock and pause icon sit on one line, vertically centred.

## Rollback
Revert the commit. Files: `src/ui/IslandView.tsx`, `src/styles.css`, `src/ui/IslandView.test.tsx`.

## Follow-up (same day)
The first version wrapped the bar clock in `<span className="clock">`, which matched the global `.clock` rule (76px dashboard clock) and blew the notch clock up. The span now has no class; a test guards it.
