import { PHASE_LABEL, type PhaseKind } from '../core/types';

export const PHASE_COLOR: Record<PhaseKind, string> = {
  focus: 'var(--focus)',
  shortBreak: 'var(--short)',
  longBreak: 'var(--long)',
};

export const PHASE_CHIP: Record<PhaseKind, string> = {
  focus: 'focus',
  shortBreak: 'short',
  longBreak: 'long',
};

export const phaseLabel = (k: PhaseKind) => PHASE_LABEL[k];

export function timeOfDay(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function dayTitle(key: string, now = Date.now()): string {
  const d = new Date(`${key}T00:00:00`);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - d.getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
}
