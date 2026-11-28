import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './settings';
import { buildIslandState } from './island';
import type { EngineSnapshot } from './engine';
import type { SessionRecord } from './types';
import { record } from './testUtils';

const NOW = new Date(2026, 2, 15, 18).getTime();
const at = (h: number) => new Date(2026, 2, 15, h).getTime();
const snap = (over: Partial<EngineSnapshot> = {}): EngineSnapshot => ({
  kind: 'focus', status: 'running', plannedSeconds: 1500, remainingMs: 600_000, endsAt: NOW + 600_000, focusCountInCycle: 1, sessionId: 's', cycleGoal: '', blockGoal: '', ...over,
});

describe('buildIslandState', () => {
  it('describes a running timer by its end time only (stable between ticks)', () => {
    const a = buildIslandState(snap(), DEFAULT_SETTINGS, [], NOW);
    const b = buildIslandState(snap({ remainingMs: 599_000 }), DEFAULT_SETTINGS, [], NOW);
    expect(a).toEqual(b);
    expect(a.endsAt).toBe(NOW + 600_000);
  });

  it('keeps the remaining time while paused', () => {
    const s = buildIslandState(snap({ status: 'paused', endsAt: null }), DEFAULT_SETTINGS, [], NOW);
    expect(s).toMatchObject({ status: 'paused', remainingMs: 600_000, endsAt: null });
  });

  it('locks the island only for a break in firm mode', () => {
    const firm = { ...DEFAULT_SETTINGS, breakMode: 'firm' as const };
    expect(buildIslandState(snap({ kind: 'shortBreak' }), firm, [], NOW).locked).toBe(true);
    expect(buildIslandState(snap({ kind: 'focus' }), firm, [], NOW).locked).toBe(false);
    expect(buildIslandState(snap({ kind: 'shortBreak' }), DEFAULT_SETTINGS, [], NOW).locked).toBe(false);
  });

  it("shows today's progress and skipped breaks", () => {
    const recs = [
      record({ startedAt: at(9) }),
      record({ startedAt: at(10), kind: 'shortBreak', completed: false, actualSeconds: 0 }),
      record({ startedAt: new Date(2026, 2, 14, 9).getTime() }),
    ];
    const s = buildIslandState(snap(), { ...DEFAULT_SETTINGS, dailyGoalSessions: 6, theme: 'ocean' }, recs, NOW);
    expect(s).toMatchObject({ sessionsToday: 1, skippedToday: 1, goal: 6, theme: 'ocean', cycleDone: 1, cycleLength: 4, breaksTakenToday: 0, focusMinutesToday: 25 });
    expect(s.streakDays).toBeGreaterThanOrEqual(1);
  });

  it('carries the next event and the warning window, and is stable between ticks', () => {
    const next = { title: 'Standup', startsAt: NOW + 60_000, endsAt: NOW + 120_000 };
    const a = buildIslandState(snap(), { ...DEFAULT_SETTINGS, calendarWarnMinutes: 15 }, [], NOW, undefined, next);
    expect(a.nextEvent).toEqual(next);
    expect(a.calendarWarnMinutes).toBe(15);
    expect(buildIslandState(snap(), DEFAULT_SETTINGS, [], NOW).nextEvent).toBeNull();
  });

  describe('week summary for the Dashboard widget', () => {
    const DAY = 86_400_000;
    const rec = (daysAgo: number, over: Partial<SessionRecord> = {}): SessionRecord => ({
      id: `r${daysAgo}-${Math.random()}`, kind: 'focus', startedAt: NOW - daysAgo * DAY, endedAt: NOW - daysAgo * DAY + 1500_000,
      plannedSeconds: 1500, actualSeconds: 1500, completed: true, deviceId: 'd', deleted: false, updatedAt: 0, ...over,
    });

    it('lists seven days of focus minutes, oldest first, today last', () => {
      const s = buildIslandState(snap(), DEFAULT_SETTINGS, [rec(0), rec(0), rec(2), rec(6, { actualSeconds: 600 }), rec(8)], NOW);
      expect(s.week.days).toHaveLength(7);
      expect(s.week.days.at(-1)).toBe(50); // two 25-minute blocks today
      expect(s.week.days[4]).toBe(25); // two days ago
      expect(s.week.days[0]).toBe(10); // six days ago
      expect(s.week.days.reduce((a, b) => a + b, 0)).toBe(85); // the block eight days ago is outside the week
    });

    it('totals the week and the completion rate', () => {
      const s = buildIslandState(snap(), DEFAULT_SETTINGS, [rec(0), rec(1), rec(2, { completed: false, actualSeconds: 300 }), rec(3, { kind: 'shortBreak', completed: false, actualSeconds: 0 })], NOW);
      expect(s.week).toMatchObject({ sessions: 2, skipped: 1, completion: 67 });
      expect(s.week.minutes).toBe(55);
    });

    it('is all zeros for an empty history and never divides by zero', () => {
      const s = buildIslandState(snap(), DEFAULT_SETTINGS, [], NOW);
      expect(s.week).toEqual({ days: [0, 0, 0, 0, 0, 0, 0], minutes: 0, sessions: 0, skipped: 0, completion: 0 });
    });

    it('does not change what the island shows for today', () => {
      const s = buildIslandState(snap(), DEFAULT_SETTINGS, [rec(0), rec(3)], NOW);
      expect(s.sessionsToday).toBe(1);
      expect(s.focusMinutesToday).toBe(25);
    });
  });
});
