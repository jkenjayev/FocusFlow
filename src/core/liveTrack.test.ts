import { describe, expect, it } from 'vitest';
import { buildLiveTrack, shortRemaining, trackIndex, trackPosition } from './liveTrack';
import { initialPhase, nextPhase, type PhaseState } from './scheduler';
import { shared } from './testUtils';

/** Walks the real scheduler so the track can never disagree with the engine's own order. */
function walkIndexes(n: number, steps: number): number[] {
  const s = shared({ focusSessionsBeforeLongBreak: n });
  let state: PhaseState = initialPhase(s);
  const out: number[] = [];
  for (let i = 0; i < steps; i++) {
    out.push(buildLiveTrack({ kind: state.kind, focusCountInCycle: state.focusCountInCycle, plannedSeconds: 60 }, s).index);
    state = nextPhase(state, s);
  }
  return out;
}

describe('live track', () => {
  it('lays the cycle out as focus, short break, ..., long break', () => {
    const t = buildLiveTrack({ kind: 'focus', focusCountInCycle: 0, plannedSeconds: 1500 }, shared());
    expect(t.segments.map((x) => x.kind[0]).join('')).toBe('fsfsfsfl');
    expect(t.segments.map((x) => x.seconds)).toEqual([1500, 300, 1500, 300, 1500, 300, 1500, 900]);
    expect(t.totalSeconds).toBe(7800);
    expect(t.index).toBe(0);
    expect(t.offsetSeconds).toBe(0);
  });

  it('follows the scheduler step by step across two cycles', () => {
    expect(walkIndexes(4, 16)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3, 4, 5, 6, 7]);
    expect(walkIndexes(2, 8)).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
  });

  it('handles a one-block cycle (focus, long break)', () => {
    expect(walkIndexes(1, 4)).toEqual([0, 1, 0, 1]);
    const t = buildLiveTrack({ kind: 'longBreak', focusCountInCycle: 1, plannedSeconds: 900 }, shared({ focusSessionsBeforeLongBreak: 1 }));
    expect(t.segments.map((x) => x.kind)).toEqual(['focus', 'longBreak']);
  });

  it('uses the real length of the current phase when settings changed mid-block', () => {
    const t = buildLiveTrack({ kind: 'shortBreak', focusCountInCycle: 2, plannedSeconds: 420 }, shared());
    expect(t.index).toBe(3);
    expect(t.segments[3]).toEqual({ kind: 'shortBreak', seconds: 420 });
    expect(t.offsetSeconds).toBe(1500 + 300 + 1500);
  });

  it('clamps out-of-range counts instead of pointing past the track', () => {
    expect(trackIndex('focus', 99, 4)).toBe(6);
    expect(trackIndex('shortBreak', 0, 4)).toBe(1);
    expect(trackIndex('shortBreak', 99, 4)).toBe(5);
    expect(trackIndex('longBreak', 3, 4)).toBe(7);
  });

  it('positions the tracker inside the current phase', () => {
    const t = buildLiveTrack({ kind: 'focus', focusCountInCycle: 1, plannedSeconds: 1500 }, shared());
    expect(trackPosition(t, 1500_000)).toBe(1800);
    expect(trackPosition(t, 600_000)).toBe(1800 + 900);
    expect(trackPosition(t, 0)).toBe(3300);
    expect(trackPosition(t, -5)).toBe(3300);
    expect(trackPosition(t, 9_999_999)).toBe(1800);
  });
});

describe('shortRemaining', () => {
  it('fits a status-bar chip and rounds up', () => {
    expect(shortRemaining(0)).toBe('0s');
    expect(shortRemaining(-1000)).toBe('0s');
    expect(shortRemaining(45_000)).toBe('45s');
    expect(shortRemaining(60_000)).toBe('1m');
    expect(shortRemaining(17 * 60_000 + 1)).toBe('18m');
    expect(shortRemaining(65 * 60_000)).toBe('1h 5m');
  });
});
