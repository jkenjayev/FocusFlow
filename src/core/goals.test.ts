import { describe, expect, it } from 'vitest';
import { goalStats, MAX_GOAL_LENGTH, rangeStart, recentGoals, sanitizeGoal } from './goals';
import { record } from './testUtils';

const at = (d: number, h = 10) => new Date(2026, 2, d, h).getTime();
const NOW = at(15, 18);

describe('sanitizeGoal', () => {
  it('trims, collapses whitespace and strips control characters', () => {
    expect(sanitizeGoal('  Focus \n on\tgrammar  ')).toBe('Focus on grammar');
    expect(sanitizeGoal('a\u0000b')).toBe('a b');
  });
  it('limits the length', () => {
    expect(sanitizeGoal('x'.repeat(500))).toHaveLength(MAX_GOAL_LENGTH);
  });
  it('rejects non-strings and keeps any language', () => {
    expect(sanitizeGoal(undefined)).toBe('');
    expect(sanitizeGoal(42)).toBe('');
    expect(sanitizeGoal('Грамматика · Grammatika · 文法')).toBe('Грамматика · Grammatika · 文法');
  });
});

describe('goalStats', () => {
  const recs = [
    record({ startedAt: at(15, 9), cycleGoal: 'Grammar', blockGoal: 'Tenses' }),
    record({ startedAt: at(15, 10), cycleGoal: 'Grammar', blockGoal: 'Articles' }),
    record({ startedAt: at(15, 11), cycleGoal: 'Algorithms', blockGoal: 'DP', actualSeconds: 3000 }),
    record({ startedAt: at(14, 11), cycleGoal: 'grammar', blockGoal: 'Tenses', completed: false, actualSeconds: 600 }),
    record({ startedAt: at(15, 12) }),
    record({ startedAt: at(15, 13), kind: 'shortBreak', cycleGoal: 'Grammar', actualSeconds: 300 }),
    record({ startedAt: at(15, 14), cycleGoal: 'Grammar', deleted: true }),
    record({ startedAt: at(1, 9), cycleGoal: 'Old' }),
  ];

  it('groups focus minutes by cycle goal, case-insensitively, most time first', () => {
    const s = goalStats(recs, 0, 'cycle');
    expect(s.map((x) => x.goal)).toEqual(['Grammar', 'Algorithms', 'Old', '']); // 60 min, 50 min, 25 min, no goal
    const grammar = s.find((x) => x.goal === 'Grammar')!;
    expect(grammar).toMatchObject({ completedBlocks: 2, interruptedBlocks: 1 });
    expect(grammar.focusMinutes).toBe(25 + 25 + 10);
  });

  it('groups by block goal', () => {
    const s = goalStats(recs, 0, 'block');
    expect(s.find((x) => x.goal === 'Tenses')).toMatchObject({ completedBlocks: 1, interruptedBlocks: 1 });
    expect(s[0]?.goal).toBe('DP');
  });

  it('puts sessions without a goal last and ignores breaks and deleted records', () => {
    const s = goalStats(recs, 0, 'cycle');
    expect(s.at(-1)).toMatchObject({ goal: '', completedBlocks: 1 });
    expect(s.reduce((n, x) => n + x.completedBlocks + x.interruptedBlocks, 0)).toBe(6); // 7 focus - 1 deleted
  });

  it('respects the start of the range', () => {
    expect(goalStats(recs, rangeStart('today', NOW), 'cycle').map((x) => x.goal)).not.toContain('Old');
    expect(goalStats(recs, rangeStart('week', NOW), 'cycle').map((x) => x.goal)).not.toContain('Old');
  });
});

describe('recentGoals / rangeStart', () => {
  it('lists distinct goals newest first', () => {
    const recs = [record({ startedAt: at(10), cycleGoal: 'A' }), record({ startedAt: at(12), cycleGoal: 'B' }), record({ startedAt: at(14), cycleGoal: 'a' })];
    expect(recentGoals(recs, 'cycle')).toEqual(['a', 'B']);
  });
  it('range starts', () => {
    expect(rangeStart('allTime', NOW)).toBe(0);
    expect(rangeStart('today', NOW)).toBe(new Date(2026, 2, 15).getTime());
    expect(rangeStart('week', NOW)).toBe(new Date(2026, 2, 9).getTime());
    expect(rangeStart('month', NOW)).toBe(new Date(2026, 1, 14).getTime());
  });
});
