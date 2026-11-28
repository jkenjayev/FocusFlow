/**
 * Translations for English, Russian and Uzbek (Latin script), without a library.
 *
 * - Every message has a stable key ("settings.language.title"); each screen's file under
 *   `messages/` registers its English, Russian and Uzbek text side by side.
 * - `t(key, vars)` fills `{name}` placeholders. A message can also be a set of plural forms; the
 *   form is chosen by `Intl.PluralRules` from `vars.count` (Russian has one/few/many/other).
 * - Missing text falls back to English, then to the key itself, so a gap is visible but never fatal.
 * - The language is "system" (the device language, English if it is not one of ours) or one of the three.
 */
export const LANGS = ['en', 'ru', 'uz'] as const;
export type Lang = (typeof LANGS)[number];

export const LANGUAGE_SETTINGS = ['system', ...LANGS] as const;
export type LanguageSetting = (typeof LANGUAGE_SETTINGS)[number];

/** Each language written in itself, so a user can always find theirs. */
export const LANGUAGE_NAMES: Record<Lang, string> = { en: 'English', ru: 'Русский', uz: 'Oʻzbekcha' };

export type PluralForms = Partial<Record<'zero' | 'one' | 'two' | 'few' | 'many', string>> & { other: string };
export type Message = string | PluralForms;
export type Messages = Record<string, Message>;
export interface MessageBundle {
  en: Messages;
  ru: Messages;
  uz: Messages;
}
export type Vars = Record<string, string | number>;
export type TFunction = (key: string, vars?: Vars) => string;

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGS as readonly string[]).includes(value);
}

/** The first of the device's preferred languages that we have; English otherwise. */
export function resolveLanguage(setting: LanguageSetting, deviceLocales: readonly string[]): Lang {
  if (setting !== 'system') return setting;
  for (const locale of deviceLocales) {
    const base = String(locale).toLowerCase().split(/[-_]/)[0];
    if (isLang(base)) return base;
  }
  return 'en';
}

/** The device's preferred languages (empty where there is no `navigator`). */
export function deviceLocales(): string[] {
  if (typeof navigator === 'undefined') return [];
  if (navigator.languages && navigator.languages.length > 0) return [...navigator.languages];
  return navigator.language ? [navigator.language] : [];
}

/** BCP 47 tag for `Intl` formatting (dates, numbers) in each language. */
export function intlLocale(lang: Lang): string {
  return lang === 'ru' ? 'ru-RU' : lang === 'uz' ? 'uz-Latn-UZ' : 'en-US';
}

const catalogs: Record<Lang, Messages> = { en: {}, ru: {}, uz: {} };

function sameMessage(a: Message, b: Message): boolean {
  return typeof a === 'string' || typeof b === 'string' ? a === b : JSON.stringify(a) === JSON.stringify(b);
}

/** Adds a screen's messages. Registering the same text twice is fine; two different texts under one key is a bug. */
export function registerMessages(bundle: MessageBundle): void {
  for (const lang of LANGS) {
    for (const [key, value] of Object.entries(bundle[lang])) {
      const have = catalogs[lang][key];
      if (have !== undefined && !sameMessage(have, value)) throw new Error(`Duplicate message key "${key}" (${lang})`);
      catalogs[lang][key] = value;
    }
  }
}

export function catalogOf(lang: Lang): Readonly<Messages> {
  return catalogs[lang];
}

const rules = new Map<Lang, Intl.PluralRules>();
function pluralCategory(lang: Lang, count: number): string {
  let r = rules.get(lang);
  if (!r) {
    r = new Intl.PluralRules(intlLocale(lang));
    rules.set(lang, r);
  }
  return r.select(count);
}

function fill(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

export function translate(lang: Lang, key: string, vars?: Vars): string {
  const msg = catalogs[lang][key] ?? catalogs.en[key];
  if (msg === undefined) return key;
  if (typeof msg === 'string') return fill(msg, vars);
  const count = Number(vars?.count ?? vars?.n ?? 0);
  const form = msg[pluralCategory(lang, Number.isFinite(count) ? count : 0) as keyof PluralForms] ?? msg.other;
  return fill(form, vars);
}

// The language used by code that is not a React component (timer messages, notifications, sync
// errors). The app sets it at start and whenever the setting changes.
let active: Lang = 'en';
export function setActiveLanguage(lang: Lang): void {
  active = lang;
}
export function getActiveLanguage(): Lang {
  return active;
}
export const t: TFunction = (key, vars) => translate(active, key, vars);

/** Placeholder names in a message ("{count} sessions" -> ["count"]), for the coverage tests. */
export function placeholdersOf(msg: Message): string[] {
  const texts = typeof msg === 'string' ? [msg] : Object.values(msg);
  const names = new Set<string>();
  for (const text of texts) for (const m of text.matchAll(/\{(\w+)\}/g)) names.add(m[1] as string);
  return [...names].sort();
}
