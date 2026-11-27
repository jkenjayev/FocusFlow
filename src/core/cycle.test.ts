import { describe, expect, it } from 'vitest';
import { cycleSummary, relativeTime } from './cycle';
import { shared } from './testUtils';

describe('cycleSummary', () => {
  it('matches the example from the brief: 4 x 25 focus, 3 x 5 short, 1 x 15 long', () => {
    expect(cycleSummary(shared())).toEqual({ focusSessions: 4, shortBreaks: 3, longBreaks: 1, focusMinutes: 100, totalMinutes: 130 });
  });
  it('follows custom values', () => {
    const s = cycleSummary(shared({ focusMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 30, focusSessionsBeforeLongBreak: 2 }));
    expect(s.totalMinutes).toBe(2 * 50 + 10 + 30);
    expect(s.shortBreaks).toBe(1);
  });
  it('a cycle of one has no short breaks', () => {
    expect(cycleSummary(shared({ focusSessionsBeforeLongBreak: 1 })).shortBreaks).toBe(0);
  });
});

describe('relativeTime', () => {
  const now = 1_000_000_000_000;
  it.each([
    [null, 'never'],
    [now - 10_000, 'just now'],
    [now - 5 * 60_000, '5 min ago'],
    [now - 3 * 3_600_000, '3 h ago'],
    [now - 24 * 3_600_000, 'yesterday'],
    [now - 4 * 86_400_000, '4 days ago'],
  ])('%s -> %s', (then, expected) => {
    expect(relativeTime(then, now)).toBe(expected);
  });
});
