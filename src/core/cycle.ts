import { t as activeT, type TFunction } from '../i18n';
import '../i18n/messages'; // the wording lives in the message catalog
import type { SharedSettings } from './types';

export interface CycleSummary {
  focusSessions: number;
  shortBreaks: number;
  longBreaks: number;
  totalMinutes: number;
  focusMinutes: number;
}

/** What one full cycle looks like with the current settings (shown live in Settings). */
export function cycleSummary(s: SharedSettings): CycleSummary {
  const n = s.focusSessionsBeforeLongBreak;
  const focusMinutes = n * s.focusMinutes;
  return {
    focusSessions: n,
    shortBreaks: n - 1,
    longBreaks: 1,
    focusMinutes,
    totalMinutes: focusMinutes + (n - 1) * s.shortBreakMinutes + s.longBreakMinutes,
  };
}

/**
 * "3 min ago", "yesterday"... for the sync status line. Worded in the app's current language by
 * default; pass `t` (e.g. from `useT()`) to use a specific one.
 */
export function relativeTime(then: number | null, now: number, t: TFunction = activeT): string {
  if (then === null) return t('shell.ago.never');
  const s = Math.max(0, Math.round((now - then) / 1000));
  if (s < 45) return t('shell.ago.justNow');
  const m = Math.round(s / 60);
  if (m < 60) return t('shell.ago.minutes', { n: m });
  const h = Math.round(m / 60);
  if (h < 24) return t('shell.ago.hours', { n: h });
  const d = Math.round(h / 24);
  return d === 1 ? t('shell.ago.yesterday') : t('shell.ago.days', { count: d });
}
