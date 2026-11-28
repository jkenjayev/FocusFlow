# ADR 0007: English, Russian and Uzbek, shared between devices

Status: accepted (2026-11-28). Scope chosen by the product owner: all app text and all quotes, Uzbek in Latin script.

## Decision
- A small in-house translator (`src/i18n`): `t(key, vars)` with `{placeholders}`, plural forms through `Intl.PluralRules` (Russian one/few/many/other), fallback to English then to the key. No library: three languages, no runtime loading, nothing to download.
- Messages live in one file per area (`src/i18n/messages/*.ts`) with the three languages side by side, so a missing translation is visible in the same diff. `docs/i18n-guide.md` holds the style and glossary.
- Setting `language`: `system` (the device language, English if it is not one of ours), `en`, `ru`, `uz`. It is a **shared** setting.
  - **Notion:** it rides in the existing shared-settings row (JSON). Older data without it loads as `system`.
  - **Obsidian:** `<folder>/Settings/FocusFlow settings.md` (front matter `language`, `updated`). Two-way: the newer side wins, the note's time is the later of its stamp and its file time (so a hand edit counts), a file at that path that is not ours is never touched.
- Separate windows (popover, island, break screen) get the language from their data (`state.lang`, `?lang=`), validated in Rust; the classic tray menu gets `tray_set_language`.
- Quotes: translations keyed by quote id (`src/data/quotes.ru.ts`, `quotes.uz.ts`), authors keyed by English name; a missing id falls back to English.
- Data written to Notion and Obsidian (column names, note properties, record titles) stays English so notes work across devices and languages.
- Tests fail on: a missing language, different placeholders, missing plural forms, Cyrillic in Uzbek, wrong Uzbek apostrophes, Latin-only Russian, a `t('key')` in the code with no message.

## Consequences
- Uzbek and Russian text was written by a model and needs a native proofread (lists of uncertain lines are in `docs/changes/2026-11-28-languages-and-widgets.md`).
- English times and dates always use `en-US` (a 24-hour Mac shows 12-hour times in English).
- macOS and Notion have no Uzbek interface: menu paths such as "System Settings → Privacy & Security" stay in English inside Uzbek text.
- Spoken announcements use the macOS voice for the language; Uzbek has no macOS voice, so only the text is Uzbek.
