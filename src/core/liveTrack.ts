import type { EngineSnapshot } from './engine';
import type { PhaseKind, SharedSettings } from './types';

/** One step of the cycle on the lock-screen progress bar. */
export interface LiveSegment {
  kind: PhaseKind;
  seconds: number;
}

/**
 * The whole cycle as one track: focus, break, focus, break, ..., long break.
 * The phone's Live Update (Android 16+ progress notification) draws it as coloured segments with a
 * tracker at the current position, so a glance at the lock screen shows where you are in the cycle,
 * not only in this block.
 */
export interface LiveTrack {
  segments: LiveSegment[];
  /** Index of the phase that is current. */
  index: number;
  /** Seconds of the track before the current phase starts. */
  offsetSeconds: number;
  /** Total length of the track in seconds. */
  totalSeconds: number;
}

const MIN_SECONDS = 1;

function durationFor(kind: PhaseKind, s: SharedSettings): number {
  const minutes = kind === 'focus' ? s.focusMinutes : kind === 'shortBreak' ? s.shortBreakMinutes : s.longBreakMinutes;
  return Math.max(MIN_SECONDS, Math.round(minutes * 60));
}

/** Which step of the cycle a phase is: focus #c is 2c, the break after focus #c is 2c - 1. */
export function trackIndex(kind: PhaseKind, focusCountInCycle: number, cycleLength: number): number {
  const n = Math.max(1, cycleLength);
  if (kind === 'focus') return Math.min(2 * n - 2, Math.max(0, 2 * focusCountInCycle));
  if (kind === 'longBreak') return 2 * n - 1;
  return Math.min(2 * n - 3, Math.max(1, 2 * focusCountInCycle - 1));
}

export function buildLiveTrack(snap: Pick<EngineSnapshot, 'kind' | 'focusCountInCycle' | 'plannedSeconds'>, s: SharedSettings): LiveTrack {
  const n = Math.max(1, Math.min(12, Math.round(s.focusSessionsBeforeLongBreak)));
  const segments: LiveSegment[] = [];
  for (let i = 0; i < n; i++) {
    segments.push({ kind: 'focus', seconds: durationFor('focus', s) });
    const brk: PhaseKind = i === n - 1 ? 'longBreak' : 'shortBreak';
    segments.push({ kind: brk, seconds: durationFor(brk, s) });
  }
  // A one-block cycle has no short break: focus, long break.
  const index = n === 1 ? (snap.kind === 'focus' ? 0 : 1) : trackIndex(snap.kind, snap.focusCountInCycle, n);
  // The current phase may have been planned before a settings change: use its real length.
  segments[index] = { kind: snap.kind, seconds: Math.max(MIN_SECONDS, Math.round(snap.plannedSeconds)) };
  const offsetSeconds = segments.slice(0, index).reduce((a, x) => a + x.seconds, 0);
  const totalSeconds = segments.reduce((a, x) => a + x.seconds, 0);
  return { segments, index, offsetSeconds, totalSeconds };
}

/** Seconds into the whole track, given how much of the current phase is left. */
export function trackPosition(track: LiveTrack, remainingMs: number): number {
  const current = track.segments[track.index]?.seconds ?? 0;
  const left = Math.min(current, Math.max(0, Math.ceil(remainingMs / 1000)));
  return track.offsetSeconds + (current - left);
}

/** "18m", "1h 5m", "45s": the short text a status-bar chip has room for. Rounded up, never negative. */
export function shortRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  if (total < 60) return `${total}s`;
  const minutes = Math.ceil(total / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
