import type { PhaseKind, SharedSettings } from './types';

export interface PhaseState {
  kind: PhaseKind;
  /** Focus sessions completed in the current cycle (0..N). */
  focusCountInCycle: number;
}

export interface NextPhase extends PhaseState {
  durationSeconds: number;
}

export function durationFor(kind: PhaseKind, s: SharedSettings): number {
  switch (kind) {
    case 'focus':
      return s.focusMinutes * 60;
    case 'shortBreak':
      return s.shortBreakMinutes * 60;
    case 'longBreak':
      return s.longBreakMinutes * 60;
  }
}

/**
 * Pure rhythm rule: N focus sessions, a short break after each one,
 * except the N-th which is followed by the long break; then a new cycle starts.
 * Example (N = 4): F S F S F S F L | F S F S F S F L ...
 */
export function nextPhase(current: PhaseState, s: SharedSettings): NextPhase {
  if (current.kind === 'focus') {
    const count = current.focusCountInCycle + 1;
    const kind: PhaseKind = count >= s.focusSessionsBeforeLongBreak ? 'longBreak' : 'shortBreak';
    return { kind, focusCountInCycle: count, durationSeconds: durationFor(kind, s) };
  }
  const count = current.kind === 'longBreak' ? 0 : current.focusCountInCycle;
  return { kind: 'focus', focusCountInCycle: count, durationSeconds: durationFor('focus', s) };
}

/** The phase a brand new / reset timer starts with. */
export function initialPhase(s: SharedSettings): NextPhase {
  return { kind: 'focus', focusCountInCycle: 0, durationSeconds: durationFor('focus', s) };
}
