import { describe, expect, it } from 'vitest';
import { durationFor, initialPhase, nextPhase, type PhaseState } from './scheduler';
import { shared } from './testUtils';

function walk(steps: number, s = shared()): string[] {
  let state: PhaseState = initialPhase(s);
  const out: string[] = [];
  for (let i = 0; i < steps; i++) {
    out.push(state.kind === 'focus' ? 'F' : state.kind === 'shortBreak' ? 'S' : 'L');
    state = nextPhase(state, s);
  }
  return out;
}

describe('scheduler', () => {
  it('starts with a focus phase of the configured length', () => {
    expect(initialPhase(shared({ focusMinutes: 40 }))).toMatchObject({ kind: 'focus', durationSeconds: 2400 });
  });

  it('follows the user example: 4 focus, 3 short breaks, then a long break', () => {
    expect(walk(10).join('')).toBe('FSFSFSFLFS');
  });

  it('honours a custom cycle length', () => {
    expect(walk(8, shared({ focusSessionsBeforeLongBreak: 2 })).join('')).toBe('FSFLFSFL');
  });

  it('with a cycle of 1 every break is a long break', () => {
    expect(walk(4, shared({ focusSessionsBeforeLongBreak: 1 })).join('')).toBe('FLFL');
  });

  it('uses the configured durations', () => {
    const s = shared({ focusMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 30 });
    expect(durationFor('focus', s)).toBe(3000);
    expect(durationFor('shortBreak', s)).toBe(600);
    expect(durationFor('longBreak', s)).toBe(1800);
  });

  it('resets the focus counter after a long break', () => {
    const s = shared({ focusSessionsBeforeLongBreak: 2 });
    const afterLong = nextPhase({ kind: 'longBreak', focusCountInCycle: 2 }, s);
    expect(afterLong).toMatchObject({ kind: 'focus', focusCountInCycle: 0 });
  });
});
