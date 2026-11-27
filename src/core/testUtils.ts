import { DEFAULT_SHARED } from './settings';
import type { Clock } from './engine';
import type { SessionRecord, SharedSettings } from './types';

export class FakeClock implements Clock {
  constructor(public t = Date.UTC(2026, 0, 5, 9, 0, 0)) {}
  now(): number {
    return this.t;
  }
  advance(ms: number): void {
    this.t += ms;
  }
}

export function shared(over: Partial<SharedSettings> = {}): SharedSettings {
  return { ...DEFAULT_SHARED, autoStartBreaks: false, autoStartFocus: false, ...over };
}

let seq = 0;
export function record(over: Partial<SessionRecord> = {}): SessionRecord {
  seq += 1;
  const startedAt = over.startedAt ?? Date.UTC(2026, 0, 5, 9, 0, 0);
  const actualSeconds = over.actualSeconds ?? 1500;
  return {
    id: `rec-${seq}`,
    kind: 'focus',
    startedAt,
    endedAt: startedAt + actualSeconds * 1000,
    plannedSeconds: 1500,
    actualSeconds,
    completed: true,
    deviceId: 'dev-1',
    deleted: false,
    updatedAt: startedAt + actualSeconds * 1000,
    ...over,
  };
}
