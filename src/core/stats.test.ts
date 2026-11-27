import { describe, expect, it } from 'vitest';
import { assessBreakHealth, computeDashboard, skipRate } from './stats';
import { record } from './testUtils';

// Local-time helper so tests are timezone independent.
const at = (y: number, mo: number, d: number, h = 10) => new Date(y, mo - 1, d, h, 0, 0).getTime();
const NOW = at(2026, 3, 15, 18);

describe('computeDashboard', () => {
  it('handles an empty history', () => {
    const d = computeDashboard([], NOW, 8);
    expect(d.allTime.focusSessions).toBe(0);
    expect(d.streakDays).toBe(0);
    expect(d.daily).toHaveLength(14);
    expect(d.goalProgress).toBe(0);
    expect(d.completionRate).toBe(0);
  });

  it('counts today, short and long breaks separately', () => {
    const recs = [
      record({ startedAt: at(2026, 3, 15, 9) }),
      record({ startedAt: at(2026, 3, 15, 10), kind: 'shortBreak', actualSeconds: 300 }),
      record({ startedAt: at(2026, 3, 15, 11) }),
      record({ startedAt: at(2026, 3, 15, 12), kind: 'longBreak', actualSeconds: 900 }),
    ];
    const d = computeDashboard(recs, NOW, 4);
    expect(d.today).toMatchObject({ focusSessions: 2, shortBreaks: 1, longBreaks: 1 });
    expect(d.today.focusMinutes).toBe(50);
    expect(d.today.breakMinutes).toBe(20);
    expect(d.goalProgress).toBe(0.5);
  });

  it('counts skipped breaks per period and per day', () => {
    const recs = [
      record({ startedAt: at(2026, 3, 15, 9) }),
      record({ startedAt: at(2026, 3, 15, 10), kind: 'shortBreak', completed: false, actualSeconds: 60 }),
      record({ startedAt: at(2026, 3, 15, 11), kind: 'longBreak', completed: false, actualSeconds: 0 }),
      record({ startedAt: at(2026, 3, 15, 12), kind: 'shortBreak', actualSeconds: 300 }),
      record({ startedAt: at(2026, 3, 12, 12), kind: 'shortBreak', completed: false, actualSeconds: 0 }),
    ];
    const d = computeDashboard(recs, NOW, 8);
    expect(d.today).toMatchObject({ skippedBreaks: 2, shortBreaks: 1, longBreaks: 0 });
    expect(d.week.skippedBreaks).toBe(3);
    expect(d.daily[14 - 1]).toMatchObject({ skippedBreaks: 2, shortBreaks: 1 });
    expect(d.daily[14 - 4]?.skippedBreaks).toBe(1);
    expect(skipRate(d.today)).toBeCloseTo(2 / 3);
    expect(d.today.breakMinutes).toBe(5); // skipped time is not rest
  });

  it('skip rate is 0 with no breaks at all', () => {
    expect(skipRate(computeDashboard([], NOW, 8).today)).toBe(0);
  });

  it('separates interrupted focus and ignores skipped breaks', () => {
    const recs = [
      record({ startedAt: at(2026, 3, 15, 9) }),
      record({ startedAt: at(2026, 3, 15, 10), completed: false, actualSeconds: 600 }),
      record({ startedAt: at(2026, 3, 15, 11), kind: 'shortBreak', completed: false, actualSeconds: 60 }),
    ];
    const d = computeDashboard(recs, NOW, 8);
    expect(d.today).toMatchObject({ focusSessions: 1, interruptedFocus: 1, shortBreaks: 0, skippedBreaks: 1 });
    expect(d.completionRate).toBe(0.5);
  });

  it('ignores soft-deleted records', () => {
    const d = computeDashboard([record({ startedAt: at(2026, 3, 15, 9), deleted: true })], NOW, 8);
    expect(d.allTime.focusSessions).toBe(0);
  });

  it('separates week and month windows', () => {
    const recs = [
      record({ startedAt: at(2026, 3, 15, 9) }),
      record({ startedAt: at(2026, 3, 10, 9) }), // 5 days ago: in week
      record({ startedAt: at(2026, 3, 1, 9) }), // 14 days ago: month only
      record({ startedAt: at(2026, 1, 1, 9) }), // old
    ];
    const d = computeDashboard(recs, NOW, 8);
    expect(d.week.focusSessions).toBe(2);
    expect(d.month.focusSessions).toBe(3);
    expect(d.allTime.focusSessions).toBe(4);
  });

  it('builds a zero-filled daily series ending today', () => {
    const d = computeDashboard([record({ startedAt: at(2026, 3, 15, 9) })], NOW, 8, 7);
    expect(d.daily).toHaveLength(7);
    expect(d.daily[6]).toMatchObject({ day: '2026-03-15', focusSessions: 1 });
    expect(d.daily[0]).toMatchObject({ day: '2026-03-09', focusSessions: 0 });
  });

  it('buckets focus minutes by local hour', () => {
    const d = computeDashboard([record({ startedAt: at(2026, 3, 15, 14) })], NOW, 8);
    expect(d.byHour[14]).toBe(25);
    expect(d.byHour[9]).toBe(0);
  });

  describe('streaks', () => {
    it('counts consecutive days ending today', () => {
      const recs = [14, 13, 12].map((day) => record({ startedAt: at(2026, 3, day) }));
      recs.push(record({ startedAt: at(2026, 3, 15) }));
      expect(computeDashboard(recs, NOW, 8).streakDays).toBe(4);
    });

    it('keeps the streak alive when today is still empty', () => {
      const recs = [14, 13].map((day) => record({ startedAt: at(2026, 3, day) }));
      expect(computeDashboard(recs, NOW, 8).streakDays).toBe(2);
    });

    it('breaks after a missed day and reports the best streak', () => {
      const recs = [15, 13, 12, 11, 10].map((day) => record({ startedAt: at(2026, 3, day) }));
      const d = computeDashboard(recs, NOW, 8);
      expect(d.streakDays).toBe(1);
      expect(d.bestStreakDays).toBe(4);
    });

    it('does not count days with only interrupted focus', () => {
      const d = computeDashboard([record({ startedAt: at(2026, 3, 15), completed: false })], NOW, 8);
      expect(d.streakDays).toBe(0);
    });
  });
});

describe('assessBreakHealth', () => {
  const totals = (taken: number, skipped: number) => ({ focusMinutes: 0, focusSessions: 0, interruptedFocus: 0, shortBreaks: taken, longBreaks: 0, skippedBreaks: skipped, breakMinutes: 0 });

  it('no breaks yet', () => {
    expect(assessBreakHealth(totals(0, 0)).level).toBe('none');
  });
  it('all breaks taken is good', () => {
    const h = assessBreakHealth(totals(5, 0));
    expect(h.level).toBe('good');
    expect(h.message).toContain('5 breaks');
  });
  it('a few skips is mostly fine', () => {
    expect(assessBreakHealth(totals(19, 1)).level).toBe('good');
  });
  it('a noticeable share of skips warns, with the numbers', () => {
    const h = assessBreakHealth(totals(8, 2)); // 20%
    expect(h.level).toBe('warn');
    expect(h.title).toBe('2 of 10 breaks skipped (20%)');
  });
  it('skipping most breaks raises an alert that mentions health and firm mode', () => {
    const h = assessBreakHealth(totals(3, 5));
    expect(h.level).toBe('alert');
    expect(h.message).toMatch(/eye strain/i);
    expect(h.message).toContain('Firm break mode');
  });
  it('three skips in one day is an alert even if the rate is low', () => {
    expect(assessBreakHealth(totals(40, 3), 3).level).toBe('alert');
  });
});
