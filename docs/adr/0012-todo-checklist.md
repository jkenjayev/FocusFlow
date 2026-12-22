# ADR 0012: To-do checklist

Status: accepted - Date: 2026-12-22

## Context
Users type the cycle goal and block goal by hand. They want a checklist and to choose one of its items as the goal.

## Decisions
1. **An item becomes a goal by its text.** Choosing an item calls the existing `setGoals`; no item id is stored in the engine or in session records. The timer, notch, popover, widgets, Notion columns, Obsidian notes, History and Dashboard work unchanged. "Is this item the goal?" compares text (case-insensitive), so item text follows the goal rules (one line, 120 characters).
2. **The user ticks items.** A 25-minute block often does not finish a task, so completing a block or cycle never ticks one. Ticking or deleting an item leaves the running goal alone; renaming an item renames the goal made from it.
3. **Sync is one row (`To-do list`) in the Notion settings database**, like liked quotes. Items are merged one by one, newest `updatedAt` wins, ties are settled by content so devices agree. Deletions are tombstones without the text.
4. **Limits**: 200 items and 200 tombstones. Even two full devices merged stay inside Notion's 100 text objects of 2000 characters per cell (tested).
5. **Not in Obsidian** for now: a two-way checkbox note needs its own conflict rules.

## Consequences
- Two items with the same text are both shown as the goal. Adding a duplicate open item is refused, but a rename or a merge can still make one.
- A device offline while more than 200 newer deletions happen elsewhere can bring an old deleted item back.
- An older app version ignores the row and keeps working.
