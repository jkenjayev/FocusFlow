# Popover no longer closes by itself while open

## What
- `island::configure` calls `win.show()` only when the island window is not already visible (new helper `needs_show`).

## Why
The menu-bar popover closes itself when it loses focus (it behaves like a menu). The 5 s heartbeat re-runs `island::resync` -> `configure`, which called `show()` on the notch window every time. On macOS tao 0.37.3 implements `show()` as `makeKeyAndOrderFront`, so the notch became the key window, the popover got `Focused(false)` and hid. Result: the popover vanished on its own, at most 5 s after opening, even while the cursor was on it.

## How to test
- `cargo test --lib` (`a_visible_island_is_not_shown_again_so_it_never_steals_focus_from_the_popover`).
- Manual (notch Mac, island on): click the menu-bar timer, keep the cursor over the popover for 30 s. It stays open. Clicking outside still closes it. Check `~/Library/Logs/FocusFlow/island.log`: no `created` line appears while it stays open.

## Risks
- If the island window is hidden by something else while the mode stays on, `is_visible` is false and it is shown again, as before.
- Not fixed here: the notch hover zone uses fixed heights (204 / 296 pt); a goal line or a vanishing music row can make the real panel taller than the zone, so hovering its bottom buttons can close it. Needs its own change.

## Rollback
Revert the commit. File: `src-tauri/src/island.rs`.
