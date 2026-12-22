import { describe, expect, it } from 'vitest';
import { surfaceSlope, tankLevel, tankMarks } from './tank';

const snap = (over: Partial<Parameters<typeof tankLevel>[0]>) => ({ kind: 'focus' as const, status: 'running' as const, plannedSeconds: 1500, remainingMs: 1_500_000, ...over });

describe('tankLevel', () => {
  it('a focus block drains', () => {
    expect(tankLevel(snap({}))).toBe(1);
    expect(tankLevel(snap({ remainingMs: 375_000 }))).toBe(0.25);
    expect(tankLevel(snap({ status: 'paused', remainingMs: 750_000 }))).toBe(0.5);
    expect(tankLevel(snap({ remainingMs: 0 }))).toBe(0);
  });

  it('a break fills it up again', () => {
    expect(tankLevel(snap({ kind: 'shortBreak', plannedSeconds: 300, remainingMs: 300_000 }))).toBe(0);
    expect(tankLevel(snap({ kind: 'longBreak', plannedSeconds: 300, remainingMs: 75_000 }))).toBe(0.75);
  });

  it('is empty before the start and never leaves 0..1', () => {
    expect(tankLevel(snap({ status: 'idle' }))).toBe(0);
    expect(tankLevel(snap({ plannedSeconds: 0 }))).toBe(0);
    expect(tankLevel(snap({ remainingMs: 9_000_000 }))).toBe(1);
    expect(tankLevel(snap({ remainingMs: -5 }))).toBe(0);
  });
});

describe('tankMarks', () => {
  it('marks round minutes at their height', () => {
    expect(tankMarks(1500)).toEqual([{ minutes: 5, at: 0.2 }, { minutes: 10, at: 0.4 }, { minutes: 15, at: 0.6 }, { minutes: 20, at: 0.8 }]);
  });

  it.each([60, 300, 900, 1500, 3000, 5400, 10_800])('stays readable for a block of %i seconds: at most six marks, all inside', (seconds) => {
    const marks = tankMarks(seconds);
    expect(marks.length).toBeLessThanOrEqual(6);
    expect(marks.every((m) => m.at > 0 && m.at < 1)).toBe(true);
  });
});

describe('surfaceSlope', () => {
  it('stays level when upright, leans against the tilt, and is limited', () => {
    expect(surfaceSlope(0, 9.8)).toBeCloseTo(0);
    expect(surfaceSlope(1, 9.7)).toBeLessThan(0);
    expect(surfaceSlope(-1, 9.7)).toBeGreaterThan(0);
    expect(Math.abs(surfaceSlope(9, 4))).toBeLessThan(0.26);
  });

  it('is flat when the phone lies on the table or the sensor gives nonsense', () => {
    expect(surfaceSlope(2, 0.5)).toBe(0);
    expect(surfaceSlope(NaN, 9)).toBe(0);
  });
});
