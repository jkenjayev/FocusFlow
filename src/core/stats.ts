import { t as activeT, type TFunction } from '../i18n';
import { localDayKey } from './format';
import type { PhaseKind, SessionRecord } from './types';

export interface DayStat {
  day: string; // YYYY-MM-DD (local)
  focusMinutes: number;
  focusSessions: number;
  shortBreaks: number;
  longBreaks: number;
  skippedBreaks: number;
}

export interface PeriodTotals {
  focusMinutes: number;
  focusSessions: number;
  interruptedFocus: number;
  shortBreaks: number;
  longBreaks: number;
  /** Breaks dismissed before they were taken. A health signal, shown prominently. */
  skippedBreaks: number;
  breakMinutes: number;
}

export interface Dashboard {
  today: PeriodTotals;
  week: PeriodTotals;
  month: PeriodTotals;
  allTime: PeriodTotals;
  /** Oldest to newest, always `days` entries, zero-filled. */
  daily: DayStat[];
  /** 24 buckets: completed focus minutes by local hour of day. */
  byHour: number[];
  streakDays: number;
  bestStreakDays: number;
  goalProgress: number; // 0..1+
  averageFocusMinutes: number;
  completionRate: number; // completed focus / all focus phases, 0..1
}

/** Share of breaks that were skipped (0..1); 0 when there were no breaks at all. */
export function skipRate(t: PeriodTotals): number {
  const total = t.shortBreaks + t.longBreaks + t.skippedBreaks;
  return total === 0 ? 0 : t.skippedBreaks / total;
}

const DAY_MS = 86_400_000;

function emptyTotals(): PeriodTotals {
  return { focusMinutes: 0, focusSessions: 0, interruptedFocus: 0, shortBreaks: 0, longBreaks: 0, skippedBreaks: 0, breakMinutes: 0 };
}

function add(t: PeriodTotals, r: SessionRecord): void {
  const minutes = r.actualSeconds / 60;
  if (r.kind === 'focus') {
    t.focusMinutes += minutes;
    if (r.completed) t.focusSessions += 1;
    else t.interruptedFocus += 1;
    return;
  }
  if (!r.completed) {
    t.skippedBreaks += 1;
    return;
  }
  t.breakMinutes += minutes;
  if (r.kind === 'shortBreak') t.shortBreaks += 1;
  else t.longBreaks += 1;
}

function startOfLocalDay(epochMs: number): number {
  const d = new Date(epochMs);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Local midnight `n` days before the local midnight of `epochMs` (DST safe). */
function daysAgoStart(epochMs: number, n: number): number {
  const d = new Date(epochMs);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d.getTime();
}

export function computeDashboard(
  all: readonly SessionRecord[],
  now: number,
  dailyGoalSessions: number,
  days = 14,
): Dashboard {
  const records = all.filter((r) => !r.deleted);
  const todayStart = startOfLocalDay(now);
  const weekStart = daysAgoStart(now, 6);
  const monthStart = daysAgoStart(now, 29);

  const today = emptyTotals();
  const week = emptyTotals();
  const month = emptyTotals();
  const allTime = emptyTotals();
  const byHour = new Array<number>(24).fill(0);
  const perDay = new Map<string, DayStat>();

  for (const r of records) {
    add(allTime, r);
    if (r.startedAt >= monthStart) add(month, r);
    if (r.startedAt >= weekStart) add(week, r);
    if (r.startedAt >= todayStart) add(today, r);

    const key = localDayKey(r.startedAt);
    let day = perDay.get(key);
    if (!day) {
      day = { day: key, focusMinutes: 0, focusSessions: 0, shortBreaks: 0, longBreaks: 0, skippedBreaks: 0 };
      perDay.set(key, day);
    }
    if (r.kind === 'focus') {
      day.focusMinutes += r.actualSeconds / 60;
      if (r.completed) {
        day.focusSessions += 1;
        const hour = new Date(r.startedAt).getHours();
        byHour[hour] = (byHour[hour] ?? 0) + r.actualSeconds / 60;
      }
    } else if (r.completed) {
      if (r.kind === 'shortBreak') day.shortBreaks += 1;
      else day.longBreaks += 1;
    } else {
      day.skippedBreaks += 1;
    }
  }

  const daily: DayStat[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = localDayKey(daysAgoStart(now, i));
    daily.push(
      perDay.get(key) ?? { day: key, focusMinutes: 0, focusSessions: 0, shortBreaks: 0, longBreaks: 0, skippedBreaks: 0 },
    );
  }

  const { current, best } = streaks(perDay, now);
  const focusPhases = allTime.focusSessions + allTime.interruptedFocus;

  return {
    today,
    week,
    month,
    allTime,
    daily,
    byHour,
    streakDays: current,
    bestStreakDays: best,
    goalProgress: dailyGoalSessions > 0 ? today.focusSessions / dailyGoalSessions : 0,
    averageFocusMinutes: allTime.focusSessions > 0 ? allTime.focusMinutes / Math.max(1, focusPhases) : 0,
    completionRate: focusPhases > 0 ? allTime.focusSessions / focusPhases : 0,
  };
}

/** A day counts when it has at least one completed focus session. */
function streaks(perDay: Map<string, DayStat>, now: number): { current: number; best: number } {
  const active = new Set([...perDay.values()].filter((d) => d.focusSessions > 0).map((d) => d.day));
  if (active.size === 0) return { current: 0, best: 0 };

  // Current: walk back from today; today may still be empty without breaking the streak.
  let current = 0;
  let cursor = startOfLocalDay(now);
  if (!active.has(localDayKey(cursor))) cursor = daysAgoStart(cursor, 1);
  while (active.has(localDayKey(cursor))) {
    current += 1;
    cursor = daysAgoStart(cursor, 1);
  }

  // Best: scan sorted active days.
  const sorted = [...active].sort();
  let best = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(`${sorted[i - 1]}T00:00:00`).getTime();
    const cur = new Date(`${sorted[i]}T00:00:00`).getTime();
    const gapDays = Math.round((cur - prev) / DAY_MS);
    run = gapDays === 1 ? run + 1 : 1;
    if (run > best) best = run;
  }
  return { current, best: Math.max(best, current) };
}

export function countByKind(records: readonly SessionRecord[], kind: PhaseKind): number {
  return records.filter((r) => !r.deleted && r.kind === kind && r.completed).length;
}

export type HealthLevel = 'none' | 'good' | 'warn' | 'alert';

export interface BreakHealth {
  level: HealthLevel;
  title: string;
  message: string;
  skipped: number;
  total: number;
  rate: number;
}

/**
 * Turns skipped breaks into a clear message. Skipping now and then is human; skipping most
 * breaks is a health risk (eye strain, posture, fatigue), so the wording escalates.
 *
 * The text comes from the message catalog. `tr` defaults to the app's active language; the UI passes
 * the translator of the language it shows. The core stays free of React.
 */
export function assessBreakHealth(t: PeriodTotals, todaySkipped = 0, tr: TFunction = activeT): BreakHealth {
  const taken = t.shortBreaks + t.longBreaks;
  const total = taken + t.skippedBreaks;
  const rate = skipRate(t);
  const pct = Math.round(rate * 100);
  const base = { skipped: t.skippedBreaks, total, rate };
  const skippedTitle = () => tr('insights.health.skippedTitle', { skipped: t.skippedBreaks, total, pct });

  if (total === 0) {
    return { ...base, level: 'none', title: tr('insights.health.none.title'), message: tr('insights.health.none.message') };
  }
  if (t.skippedBreaks === 0) {
    return { ...base, level: 'good', title: tr('insights.health.great.title'), message: tr('insights.health.great.message', { count: taken }) };
  }
  if (rate > 0.3 || todaySkipped >= 3) {
    return { ...base, level: 'alert', title: skippedTitle(), message: tr('insights.health.alert.message') };
  }
  if (rate > 0.1) {
    return { ...base, level: 'warn', title: skippedTitle(), message: tr('insights.health.warn.message') };
  }
  return {
    ...base,
    level: 'good',
    title: tr('insights.health.mostly.title'),
    message: tr('insights.health.mostly.message', { skipped: t.skippedBreaks, total, pct }),
  };
}
