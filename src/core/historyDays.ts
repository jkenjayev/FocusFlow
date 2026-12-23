import { localDayKey } from './format';
import type { SessionRecord } from './types';

export interface HistoryDay {
  key: string;
  focusMinutes: number;
  blocks: number;
  /** Newest first. */
  items: SessionRecord[];
}

/** The history as days, newest first, without deleted sessions. */
export function historyDays(records: readonly SessionRecord[]): HistoryDay[] {
  const days = new Map<string, HistoryDay>();
  for (const r of records.filter((x) => !x.deleted).sort((a, b) => b.startedAt - a.startedAt)) {
    const key = localDayKey(r.startedAt);
    const day = days.get(key) ?? { key, focusMinutes: 0, blocks: 0, items: [] };
    if (r.kind === 'focus') {
      day.focusMinutes += r.actualSeconds / 60;
      if (r.completed) day.blocks += 1;
    }
    day.items.push(r);
    days.set(key, day);
  }
  return [...days.values()];
}

/** Where a session sits in its day, as parts of 24 hours (0..1). Never past midnight, never too thin to see. */
export function placeInDay(r: Pick<SessionRecord, 'startedAt' | 'actualSeconds'>): { left: number; width: number } {
  const d = new Date(r.startedAt);
  const left = (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86_400;
  return { left, width: Math.min(1 - left, Math.max(0.004, r.actualSeconds / 86_400)) };
}
