import { localDayKey } from './format';
import type { SessionRecord } from './types';

export const MAX_GOAL_LENGTH = 120;
export const NO_GOAL = 'No goal';

/** One line, no control characters, trimmed, at most 120 characters. Untrusted input safe. */
export function sanitizeGoal(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_GOAL_LENGTH)
    .trim();
}

export interface GoalStat {
  /** The goal text, or '' for sessions without one. */
  goal: string;
  focusMinutes: number;
  completedBlocks: number;
  interruptedBlocks: number;
  lastUsedAt: number;
}

/**
 * Focus time per goal (completed and interrupted focus blocks) since `sinceMs`.
 * `by` picks the cycle goal or the block goal. Most time first; "no goal" sorts last.
 */
export function goalStats(records: readonly SessionRecord[], sinceMs: number, by: 'cycle' | 'block'): GoalStat[] {
  const map = new Map<string, GoalStat>();
  for (const r of records) {
    if (r.deleted || r.kind !== 'focus' || r.startedAt < sinceMs) continue;
    const goal = sanitizeGoal(by === 'cycle' ? r.cycleGoal : r.blockGoal);
    const key = goal.toLowerCase();
    const stat = map.get(key) ?? { goal, focusMinutes: 0, completedBlocks: 0, interruptedBlocks: 0, lastUsedAt: 0 };
    stat.focusMinutes += r.actualSeconds / 60;
    if (r.completed) stat.completedBlocks += 1;
    else stat.interruptedBlocks += 1;
    stat.lastUsedAt = Math.max(stat.lastUsedAt, r.startedAt);
    map.set(key, stat);
  }
  return [...map.values()].sort((a, b) => (a.goal === '' ? 1 : b.goal === '' ? -1 : b.focusMinutes - a.focusMinutes));
}

/** Distinct non-empty cycle goals, newest first (for filters and suggestions). */
export function recentGoals(records: readonly SessionRecord[], by: 'cycle' | 'block', limit = 12): string[] {
  const seen = new Map<string, { goal: string; at: number }>();
  for (const r of records) {
    if (r.deleted) continue;
    const goal = sanitizeGoal(by === 'cycle' ? r.cycleGoal : r.blockGoal);
    if (!goal) continue;
    const k = goal.toLowerCase();
    const prev = seen.get(k);
    if (!prev || r.startedAt > prev.at) seen.set(k, { goal, at: r.startedAt });
  }
  return [...seen.values()].sort((a, b) => b.at - a.at).slice(0, limit).map((x) => x.goal);
}

/** Start of the dashboard range (local time), 0 for all time. */
export function rangeStart(range: 'today' | 'week' | 'month' | 'allTime', now: number): number {
  if (range === 'allTime') return 0;
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  if (range === 'week') d.setDate(d.getDate() - 6);
  if (range === 'month') d.setDate(d.getDate() - 29);
  return d.getTime();
}

export { localDayKey };
