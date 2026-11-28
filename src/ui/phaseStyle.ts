import { getActiveLanguage, intlLocale, translate, type Lang } from '../i18n';
import '../i18n/messages';
import type { PhaseKind } from '../core/types';

export const PHASE_COLOR: Record<PhaseKind, string> = {
  focus: 'var(--focus)',
  shortBreak: 'var(--short)',
  longBreak: 'var(--long)',
};

export const PHASE_CHIP: Record<PhaseKind, string> = {
  focus: 'focus',
  shortBreak: 'short',
  longBreak: 'long',
};

/** "Focus", "Short break", "Long break" in the given language (default: the app's active one). */
export const phaseLabel = (k: PhaseKind, lang: Lang = getActiveLanguage()): string => translate(lang, `phase.${k}`);

// --- Dates and times, in the language of the app -------------------------------------------------
// `Intl` can lack data for a locale (older engines silently fall back to the device language, some
// throw on an unknown tag). Uzbek (Latin) is the one most likely to be missing, so it has its own
// names to fall back on; nothing here ever throws.

const UZ_WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
const UZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const UZ_MONTHS_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];

/** A formatter for the language, or null when the engine has no data for it (or throws). */
function formatterFor(lang: Lang, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat | null {
  try {
    const f = new Intl.DateTimeFormat(intlLocale(lang), options);
    // A fallback to the device language is not what the user asked for.
    return f.resolvedOptions().locale.toLowerCase().startsWith(lang) ? f : null;
  } catch {
    return null;
  }
}

function englishFormat(d: Date, options: Intl.DateTimeFormatOptions): string {
  try {
    return new Intl.DateTimeFormat('en-US', options).format(d);
  } catch {
    return d.toDateString();
  }
}

const two = (n: number) => String(n).padStart(2, '0');
const capitalize = (s: string) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

/** "09:05" (24 h) in Russian and Uzbek, "09:05 AM" in English. */
export function timeOfDay(ms: number, lang: Lang = getActiveLanguage()): string {
  const d = new Date(ms);
  const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
  const f = formatterFor(lang, options);
  if (f) return f.format(d);
  if (lang === 'uz') return `${two(d.getHours())}:${two(d.getMinutes())}`;
  return englishFormat(d, options);
}

/** "15 Nov" style label for a `YYYY-MM-DD` day key (chart axes), in the given language. */
export function shortDayLabel(key: string, lang: Lang = getActiveLanguage()): string {
  const d = new Date(`${key}T00:00:00`);
  const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  const f = formatterFor(lang, options);
  if (f) return f.format(d);
  if (lang === 'uz') return `${d.getDate()}-${UZ_MONTHS_SHORT[d.getMonth()]}`;
  return englishFormat(d, options);
}

/** "Today", "Yesterday", otherwise "Sunday, 15 November" in the given language. */
export function dayTitle(key: string, now = Date.now(), lang: Lang = getActiveLanguage()): string {
  const d = new Date(`${key}T00:00:00`);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - d.getTime()) / 86_400_000);
  if (diff === 0) return translate(lang, 'common.today');
  if (diff === 1) return translate(lang, 'common.yesterday');
  const options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' };
  const f = formatterFor(lang, options);
  if (f) return capitalize(f.format(d));
  if (lang === 'uz') return capitalize(`${UZ_WEEKDAYS[d.getDay()]}, ${d.getDate()}-${UZ_MONTHS[d.getMonth()]}`);
  return englishFormat(d, options);
}
