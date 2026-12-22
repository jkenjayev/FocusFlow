# Translating FocusFlow (English, Russian, Uzbek)

How the app is translated, and the house style for each language. Read this before touching any text.

## How it works
- `src/i18n/index.ts`: `t(key, vars)` (code outside React), `useT()` (components, from `src/ui/useT.ts`), `translate(lang, key, vars)`.
- Every screen/area registers its text in `src/i18n/messages/<area>.ts` as `{ en, ru, uz }` side by side. Shared words live in `common.ts` (do not edit it; reuse its keys).
- Keys are `area.thing.detail`, e.g. `settings.calendar.title`. English is the source: write it first, then ru, then uz.
- Placeholders are `{name}`. Keep them identical in every language. Plural messages are objects (`one`, `few`, `many`, `other`) chosen by `vars.count`:
  - English needs `one`, `other`; Russian needs `one`, `few`, `many`, `other`; Uzbek needs `other` (it does not inflect after numbers).
- Tests (`src/i18n/coverage.test.ts`) fail on: a missing language, different placeholders, missing plural forms, Cyrillic in Uzbek, wrong Uzbek apostrophes, Latin-only Russian, or a `t('key')` in the code with no message.
- Default language in tests is English, so existing tests that read English text keep working. Never translate text that other code parses or compares (ids, settings keys, Notion/Obsidian column names, file names).
- The popover, island and overlay are separate windows: they get the language from their state / URL (`state.lang`, `params.lang`) and call `translate(lang, key, vars)`.

## What NOT to translate
Product and service names: FocusFlow, Notion, Obsidian, Shortcuts, YouTube, Google, iCloud, Exchange, Spotify, Music, macOS, Markdown, Dataview. Keyboard keys, file names, URLs, shortcut names the user types. Data written to Notion/Obsidian stays English (column names, note properties) so notes work across devices.

## Russian style
- Neutral and polite: prefer imperatives and impersonal phrases (**Нажмите…**, **Выберите…**); when a pronoun is unavoidable use «вы» (lowercase).
- Sentence case for UI labels; no trailing period on short labels; keep full stops in descriptions.
- Numbers with units: «25 мин», «1 ч 40 мин». Use `common.*` plural keys for counts.
- Use «ё» only where it changes meaning; use «—» (em dash) with spaces; quotes «ёлочки».

## Uzbek style (Latin script, current official orthography)
- **Latin only.** Write `oʻ` and `gʻ` with the modifier letter **ʻ (U+02BB)**, e.g. `Oʻzbekcha`, `Tugʻilgan`; `sh`, `ch`, `ng` as usual. Never use `o'`, `o’`, `o‘`, `g'`.
- Polite «siz» form, imperative in the polite form (**Tanlang**, **Bosing**, **Yoqing**).
- Prefer common Uzbek words; keep established technical loanwords people really use (sinxronlash, fayl, sozlamalar).
- Sentence case; no trailing period on short labels.

## Glossary (use these consistently)
| English | Russian | Uzbek |
|---|---|---|
| Focus (block) | Фокус | Fokus |
| Short break / Long break | Короткий перерыв / Длинный перерыв | Qisqa tanaffus / Uzoq tanaffus |
| Break | Перерыв | Tanaffus |
| Session | Сессия | Seans |
| Cycle (goal) | Цикл (цель цикла) | Sikl (sikl maqsadi) |
| Block goal | Цель блока | Blok maqsadi |
| To-do (list, item) | Задачи, задача | Vazifalar, vazifa |
| Streak | Серия дней | Ketma-ket kunlar |
| Dashboard | Панель | Panel |
| History | История | Tarix |
| Quotes | Цитаты | Iqtiboslar |
| Settings | Настройки | Sozlamalar |
| Sync / Syncing | Синхронизация | Sinxronlash |
| Skip / Skipped break | Пропустить / Пропущенный перерыв | Oʻtkazib yuborish / Oʻtkazib yuborilgan tanaffus |
| Firm break / Flexible break | Строгий перерыв / Гибкий перерыв | Qatʼiy tanaffus / Moslashuvchan tanaffus |
| Do Not Disturb | Не беспокоить | Bezovta qilmang |
| Background Sounds | Фоновые звуки | Fon tovushlari |
| Menu bar | Строка меню | Menyu paneli |
| Notch island | Остров у выреза | Kamera chiqigʻi oroli |
| Popover (menu-bar card) | Карточка в строке меню | Menyu paneli kartasi |
| Overlay (break screen) | Экран перерыва | Tanaffus ekrani |
| Calendar | Календарь | Taqvim |
| Vault (Obsidian) | Хранилище | Xazina (vault) |
| Streak / Daily goal | Серия / Дневная цель | Ketma-ketlik / Kunlik maqsad |
| Liked quotes | Избранные цитаты | Sevimli iqtiboslar |

If you need a word that is not here, pick the plainest everyday term and use it the same way everywhere. Where unsure, prefer clarity over literal translation. Uzbek text will be proofread by a native speaker: do not invent words.
