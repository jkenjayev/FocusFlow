import type { EngineSnapshot } from './engine';

export type FaceDownAction = 'start' | 'pause' | null;

/**
 * What moving the phone does to the timer. Laid face down: a focus block starts or goes on. Picked up:
 * the running focus block pauses. Breaks are left alone, they are for walking away.
 */
export function faceDownAction(posture: 'down' | 'up', snap: Pick<EngineSnapshot, 'kind' | 'status'>): FaceDownAction {
  if (snap.kind !== 'focus') return null;
  if (posture === 'down') return snap.status === 'running' ? null : 'start';
  return snap.status === 'running' ? 'pause' : null;
}
