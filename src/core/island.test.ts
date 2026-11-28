import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './settings';
import { buildIslandState } from './island';
import type { EngineSnapshot } from './engine';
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
});
