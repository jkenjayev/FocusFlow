# 2026-11-28: Russian and Uzbek, shared language, widgets

## What
- Whole app in English, Russian and Uzbek (Latin): main window, popover, island, break screen, warnings, notifications, sync messages, tray menu, and all 197 quotes. Settings > Appearance > Language: System / English / Русский / Oʻzbekcha. Shared through Notion (settings row) and Obsidian (settings note). ADR 0007.
- Android widgets: timer (live countdown ring) and today (focus time, goal ring, streak, skipped breaks), light/dark, three languages, added from Settings. ADR 0008.
- macOS widgets: the same two, built as a WidgetKit extension and embedded by the Mac build. **Not active yet**: macOS refuses to load an ad-hoc signed widget (details and the way forward in ADR 0008). The data file and reload bridge work.
- Fixes found on the way: the island did not grow when a music row appeared while it was open; the widgets row would have been hidden on phones (checked on the emulator).

## How to test
1. Settings > Appearance > Language: switch; every screen, the popover, island, break screen and the right-click tray menu follow. "System" follows the Mac/phone language.
2. Two devices with the same Notion (or vault): change the language on one, sync, the other follows.
3. Android: Settings > Add timer widget / Add today widget; start a timer, leave the app: the widget counts down.
4. Mac: the widget does not appear in Edit Widgets until the app is signed with a Team ID (ADR 0008). To check what does work: `~/Library/Application Support/com.focusflow.desktop/widget.json` is rewritten when the timer or today's numbers change, and `pluginkit -mAvvv -p com.apple.widgetkit-extension | grep focusflow` lists the extension.
5. `npm test`, `cd src-tauri && cargo test`, `npm run test:install`.

## Rollback
Revert the commits. The language setting is ignored by older versions. Delete `FocusFlowWidget.appex` from the app to drop the Mac widget.

## Risks and review
- **Native-speaker proofreading needed** for Russian and Uzbek. Lines the translators were least sure of:
  - Russian quotes: q018, q026, q029, q033, q039, q054, q067, q075, q085, q115, q121, q143, q146, q152, q157, q175, q176; authors Уилл Дюрант, Джон Леббок, Энн Ламотт, Роберт Кольер, Хелен Хейс, Дж. Р. Р. Толкин.
  - Uzbek quotes: q017, q018, q025, q027, q031, q033, q037–q039, q041, q050, q056, q057, q064, q067, q079, q085, q104, q115, q116, q123, q152, q157, q164, q175, q193; authors Fridrix Nitsshe, Uill Durant, Bryus Li, Jon Lebbok, Enn Lamott, Xelen Xeyz, Robert Kolyer, Ralf Uoldo Emerson, Leonardo da Vinchi, Stiv Djobs.
  - Uzbek interface words chosen by the translators: «Bosqich» (phase, tray), «Sevimli» (Like), «Yana xush kelibsiz», «Ustida ishlagan vazifangiz», theme names (Quyosh botishi, Atirgul, Oʻrmon).
- The macOS widget is built but macOS declines to show it with ad-hoc signing (see above). No Mac widget is visible to users yet.
- Obsidian and Notion keep English names for their data on purpose.
