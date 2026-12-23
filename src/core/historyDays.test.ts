import { describe, expect, it } from 'vitest';
import { historyDays, placeInDay } from './historyDays';
import { record } from './testUtils';

const at = (day: number, h: number, m = 0) => new Date(2026, 0, day, h, m).getTime();

describe('historyDays', () => {
  it('groups by local day, newest first, and counts focus only', () => {
    const days = historyDays([
      record({ startedAt: at(5, 9) }),
      record({ startedAt: at(6, 9), actualSeconds: 600, completed: false }),
      record({ startedAt: at(6, 10) }),
      record({ startedAt: at(6, 11), kind: 'shortBreak', actualSeconds: 300 }),
      record({ startedAt: at(7, 9), deleted: true }),
    ]);
    expect(days.map((d) => d.key)).toEqual(['2026-01-06', '2026-01-05']);
    expect(days[0]).toMatchObject({ focusMinutes: 35, blocks: 1 });
    expect(days[0]!.items.map((r) => new Date(r.startedAt).getHours())).toEqual([11, 10, 9]);
  });
});

describe('placeInDay', () => {
  it('puts a session on the 24-hour strip', () => {
    expect(placeInDay({ startedAt: at(5, 12), actualSeconds: 21_600 })).toEqual({ left: 0.5, width: 0.25 });
  });

  it('never runs past midnight and is never invisible', () => {
    const late = placeInDay({ startedAt: at(5, 23, 50), actualSeconds: 3600 });
    expect(late.left + late.width).toBeLessThanOrEqual(1);
    expect(placeInDay({ startedAt: at(5, 9), actualSeconds: 1 }).width).toBeGreaterThan(0);
  });
});
