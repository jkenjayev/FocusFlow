import type { EngineSnapshot } from './engine';

/** How full the phone's timer screen is, 0..1. A focus block drains it, a break fills it up again. */
export function tankLevel(snap: Pick<EngineSnapshot, 'kind' | 'status' | 'plannedSeconds' | 'remainingMs'>): number {
  if (snap.status === 'idle' || snap.plannedSeconds <= 0) return 0;
  const left = Math.min(1, Math.max(0, snap.remainingMs / (snap.plannedSeconds * 1000)));
  return snap.kind === 'focus' ? left : 1 - left;
}

export interface TankMark {
  minutes: number;
  /** Height on the screen, 0..1. */
  at: number;
}

/** Minute marks up the side, like a measuring jug: round steps, at most six. */
export function tankMarks(plannedSeconds: number): TankMark[] {
  const total = plannedSeconds / 60;
  const step = [1, 5, 10, 15, 30, 60].find((s) => total / s <= 7) ?? 60;
  const marks: TankMark[] = [];
  for (let m = step; m < total; m += step) marks.push({ minutes: m, at: m / total });
  return marks;
}

/** The surface never leans further than this, however the phone is held. */
const MAX_LEAN = Math.tan((14 * Math.PI) / 180);

/**
 * How much the liquid's surface rises per pixel to the right so that it stays level while the phone
 * leans, from the gravity the motion sensor measures (x to the right, y up, m/s²). 0 when the phone lies flat.
 */
export function surfaceSlope(x: number, y: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(y) || y < 3) return 0;
  return Math.min(MAX_LEAN, Math.max(-MAX_LEAN, -x / y));
}
