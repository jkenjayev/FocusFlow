# To-do checklist, with items usable as the cycle or block goal

## What
- **To-do tab** (`src/ui/TodosView.tsx`): add, tick, edit, delete, clear done. **Cycle** / **Block** on an item makes it that goal; pressing again clears it.
- **From to-do** (`src/ui/TodoPicker.tsx`) next to both goal fields on the desktop and phone Focus screens; hidden while nothing is open.
- `src/core/todos.ts` (pure rules and merge), `src/app/todoList.ts` (user actions), `src/sync/todoSync.ts` (Notion row), `LocalStore` (saved in `data.json`). English, Russian and Uzbek.
- **Fix, goals**: a goal chosen during the long break was wiped when the break ended; it is now kept for the next cycle. The old goals are now also cleared when the long break ends while the app is closed.
- **Fix, phone tab bar**: six tabs fit a 360 px screen (smaller icons and labels, and the page no longer grows with the bar).
- **Fix, tests**: `src/player` tests run in jsdom. They need `sessionStorage`, which Node only has from version 25, so five failed on older versions.

## Why
See ADR 0012.

## How to test
- `npm run typecheck && npm test && npm run build`
- `npm run dev`: To-do > add two items > press Cycle on one and Block on the other > Focus shows both as goals.
- During a long break choose a goal, let the break end: the goal is still there.
- With Notion connected on two devices: add, tick and delete on each, sync, and compare. *Not yet tried against the real Notion API, only the test double.*

## Rollback
Revert the commits. `todos*` fields left in `data.json` and the `To-do list` row in Notion are ignored by older versions.
