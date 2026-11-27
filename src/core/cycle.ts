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

/** "3 min ago", "yesterday"... for the sync status line. */
export function relativeTime(then: number | null, now: number): string {
  if (then === null) return 'never';
  const s = Math.max(0, Math.round((now - then) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
