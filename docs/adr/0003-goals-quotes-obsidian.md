# ADR 0003: Goals, quotes, Obsidian

Status: accepted - Date: 2026-11-28

## Decisions
1. **Goals live on the record** (`cycleGoal`, `blockGoal`, optional) and in the engine state. The cycle goal and block title are cleared when a cycle ends (after the long break) or on reset; "redo cycle" restores them. Goals travel in Notion's JSON column (always) and in two readable columns (added to existing databases with a non-destructive PATCH; if that is refused, sync continues without the columns).
2. **Quotes are bundled data with stable ids** (q001...). Append only: likes are stored by id. Likes are a map id -> signed timestamp (positive = liked, negative = un-liked), merged per id by newest write, so an un-like on one device beats an older like on another. Notion stores them as a second row in the settings database, chunked below Notion's 2000-character limit.
3. **Obsidian = Markdown files, no plugin.** One note per session (YAML front matter is the data, the body is the user's), regenerated daily and liked-quotes notes. Two-way: every file is re-read when new or when its modification time changed (a late-arriving old file from iCloud/Obsidian Sync is still new to us); hand edits of goals / `deleted` are adopted; a record with a pending local change always wins over its file; a missing file is never a deletion. Notion and Obsidian are independent outboxes in the local store: what one backend delivers is queued for the other, never echoed back.
4. **Vault access is confined in Rust**: absolute vault root, relative `.md` paths only, no `..`, no hidden segments, no symlinks followed or written through, 256 KB cap, atomic temp+rename writes, folder name restricted to one safe segment.
5. **Menu-bar-only by default**: LSUIElement plus a runtime Dock toggle. The click behaviour is decided by a pure native function; a click on a paused timer's menu-bar item resumes it.

## Risks
- Obsidian sync cannot know if two devices edited the same goal at the same time (last write wins by file time).
- The LSUIElement app has no menu bar, so copy/paste shortcuts rely on the default Edit menu being present in the hidden main menu; verify paste in the token field on the installed app.
