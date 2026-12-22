import { sanitizeGoal } from './goals';
import { durationFor, initialPhase, nextPhase, type NextPhase } from './scheduler';
import type { PhaseKind, SessionRecord, SharedSettings } from './types';

export type EngineStatus = 'idle' | 'running' | 'paused';

export interface Clock {
  now(): number;
}

export const systemClock: Clock = { now: () => Date.now() };

export interface EngineSnapshot {
  kind: PhaseKind;
  status: EngineStatus;
  plannedSeconds: number;
  remainingMs: number;
  /** Epoch ms when the running phase ends; null unless running. */
  endsAt: number | null;
  focusCountInCycle: number;
  sessionId: string | null;
  cycleGoal: string;
  blockGoal: string;
}

export type EndReason = 'completed' | 'skipped' | 'reset';

export type EngineEvent =
  | { type: 'phaseStarted'; snapshot: EngineSnapshot }
  | { type: 'paused'; snapshot: EngineSnapshot }
  | { type: 'resumed'; snapshot: EngineSnapshot }
  | { type: 'phaseEnded'; record: SessionRecord | null; reason: EndReason; snapshot: EngineSnapshot };

export type EngineListener = (event: EngineEvent) => void;

export interface EngineDeps {
  clock: Clock;
  deviceId: string;
  newId: () => string;
  /** Always read fresh, so settings edits apply from the next phase. */
  getSettings: () => SharedSettings;
}

/** Persisted shape (small, JSON-safe) so a running timer survives an app restart. */
export interface PersistedEngine {
  kind: PhaseKind;
  status: EngineStatus;
  plannedSeconds: number;
  remainingMs: number;
  endsAt: number | null;
  startedAt: number | null;
  focusCountInCycle: number;
  sessionId: string | null;
  /** Goal of the current cycle and of the current/next block. Optional in old saved files. */
  cycleGoal?: string;
  blockGoal?: string;
  /** Goals chosen during the long break are for the next cycle: they outlive the break. */
  keepCycleGoal?: boolean;
  keepBlockGoal?: boolean;
}

/** Interrupted phases shorter than this are noise and are not recorded. */
export const MIN_RECORDED_SECONDS = 10;

/**
 * The timer state machine. Time is derived from wall-clock timestamps (never from
 * counting ticks), so sleeping laptops, throttled webviews and restarts stay exact.
 * It knows nothing about Notion, the OS or the UI: it only emits events.
 */
export class TimerEngine {
  private s: Required<PersistedEngine>;
  private readonly listeners = new Set<EngineListener>();

  constructor(
    private readonly deps: EngineDeps,
    restored?: PersistedEngine | null,
  ) {
    this.s = restored
      ? {
          ...restored,
          cycleGoal: sanitizeGoal(restored.cycleGoal),
          blockGoal: sanitizeGoal(restored.blockGoal),
          keepCycleGoal: restored.keepCycleGoal === true,
          keepBlockGoal: restored.keepBlockGoal === true,
        }
      : this.fresh(initialPhase(deps.getSettings()), '', '');
    if (restored) this.recoverAfterRestart();
  }

  subscribe(listener: EngineListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): EngineSnapshot {
    const { clock } = this.deps;
    const remainingMs =
      this.s.status === 'running' && this.s.endsAt !== null
        ? Math.max(0, this.s.endsAt - clock.now())
        : this.s.remainingMs;
    return {
      kind: this.s.kind,
      status: this.s.status,
      plannedSeconds: this.s.plannedSeconds,
      remainingMs,
      endsAt: this.s.status === 'running' ? this.s.endsAt : null,
      focusCountInCycle: this.s.focusCountInCycle,
      sessionId: this.s.sessionId,
      cycleGoal: this.s.cycleGoal,
      blockGoal: this.s.blockGoal,
    };
  }

  /**
   * Sets the cycle goal and/or the title of the current/next block. Allowed at any time; the
   * values at the moment a phase ends are stored with its record.
   */
  setGoals(patch: { cycleGoal?: string; blockGoal?: string }): void {
    const cycleGoal = sanitizeGoal(patch.cycleGoal ?? this.s.cycleGoal);
    const blockGoal = sanitizeGoal(patch.blockGoal ?? this.s.blockGoal);
    if (this.s.kind === 'longBreak') {
      // The old cycle is over: a goal changed now is the next cycle's.
      if (cycleGoal !== this.s.cycleGoal) this.s.keepCycleGoal = true;
      if (blockGoal !== this.s.blockGoal) this.s.keepBlockGoal = true;
    }
    this.s.cycleGoal = cycleGoal;
    this.s.blockGoal = blockGoal;
  }

  serialize(): PersistedEngine {
    return { ...this.s };
  }

  /**
   * The moment an action really happened: `at` when it is a sane recent past (a press on the phone's
   * lock screen that reached a suspended app late), otherwise now. Never in the future, never more
   * than a minute back.
   */
  private actionTime(at?: number): number {
    const now = this.deps.clock.now();
    if (at === undefined || !Number.isFinite(at) || at > now || at < now - 60_000) return now;
    return at;
  }

  /**
   * Start from idle, or resume from pause. No-op while already running.
   * `at` (resume only): when the user pressed resume, if that was a moment ago.
   */
  start(at?: number): void {
    if (this.s.status === 'running') return;
    const now = this.deps.clock.now();
    if (this.s.status === 'paused') {
      this.s.status = 'running';
      this.s.endsAt = this.actionTime(at) + this.s.remainingMs;
      this.emit({ type: 'resumed', snapshot: this.getSnapshot() });
      return;
    }
    this.s.status = 'running';
    this.s.sessionId = this.deps.newId();
    this.s.startedAt = now;
    this.s.endsAt = now + this.s.remainingMs;
    this.emit({ type: 'phaseStarted', snapshot: this.getSnapshot() });
  }

  /** `at`: when the user pressed pause, if that was a moment ago (see `actionTime`). */
  pause(at?: number): void {
    if (this.s.status !== 'running' || this.s.endsAt === null) return;
    this.s.remainingMs = Math.max(0, this.s.endsAt - this.actionTime(at));
    this.s.status = 'paused';
    this.s.endsAt = null;
    this.emit({ type: 'paused', snapshot: this.getSnapshot() });
  }

  /**
   * Skip. A break is skipped to the next focus phase. A focus phase is abandoned
   * (recorded as interrupted) and stays on focus, because it was not completed.
   */
  skip(): void {
    if (this.s.status === 'idle') {
      // Dismissing a break that never started is still a skipped break: it matters for health.
      if (this.s.kind !== 'focus') this.advance('skipped', this.skippedIdleBreak(), false);
      return;
    }
    const record = this.buildRecord(false);
    if (this.s.kind === 'focus') {
      this.enter(
        {
          kind: 'focus',
          focusCountInCycle: this.s.focusCountInCycle,
          durationSeconds: durationFor('focus', this.deps.getSettings()),
        },
        false,
      );
      this.emit({ type: 'phaseEnded', record, reason: 'skipped', snapshot: this.getSnapshot() });
      return;
    }
    this.advance('skipped', record, false);
  }

  /**
   * Finish the focus phase early and start its break at once. Unlike `skip` the focus phase counts as
   * completed (with the time actually spent), so the session count and the cycle move on.
   * Only a running or paused focus phase can be ended this way; anything else is ignored.
   */
  startBreakNow(): void {
    if (this.s.kind !== 'focus' || this.s.status === 'idle') return;
    const record = this.buildRecord(true, true);
    this.advance('completed', record, true, true);
  }

  /** Abandon everything and return to a fresh first focus phase. */
  reset(): void {
    let record: SessionRecord | null = null;
    if (this.s.status !== 'idle') record = this.buildRecord(false);
    else if (this.s.kind !== 'focus') record = this.skippedIdleBreak();
    this.enter(initialPhase(this.deps.getSettings()), false);
    this.s.cycleGoal = '';
    this.s.blockGoal = '';
    this.emit({ type: 'phaseEnded', record, reason: 'reset', snapshot: this.getSnapshot() });
  }

  /** Call frequently (UI timer). Completes the running phase once its time is up. */
  tick(): void {
    if (this.s.status !== 'running' || this.s.endsAt === null) return;
    if (this.deps.clock.now() < this.s.endsAt) return;
    const record = this.buildRecord(true);
    this.advance('completed', record, true);
  }

  /** Settings edited: an idle (not started) phase adopts the new duration right away. */
  onSettingsChanged(): void {
    if (this.s.status !== 'idle') return;
    const seconds = durationFor(this.s.kind, this.deps.getSettings());
    this.s.plannedSeconds = seconds;
    this.s.remainingMs = seconds * 1000;
  }

  // ---- internals ---------------------------------------------------------

  private fresh(p: NextPhase, cycleGoal: string, blockGoal: string): Required<PersistedEngine> {
    return {
      cycleGoal,
      blockGoal,
      keepCycleGoal: false,
      keepBlockGoal: false,
      kind: p.kind,
      status: 'idle',
      plannedSeconds: p.durationSeconds,
      remainingMs: p.durationSeconds * 1000,
      endsAt: null,
      startedAt: null,
      focusCountInCycle: p.focusCountInCycle,
      sessionId: null,
    };
  }

  private enter(p: NextPhase, running: boolean): void {
    this.s = this.fresh(p, this.s.cycleGoal, this.s.blockGoal);
    if (running) {
      const now = this.deps.clock.now();
      this.s.status = 'running';
      this.s.sessionId = this.deps.newId();
      this.s.startedAt = now;
      this.s.endsAt = now + this.s.remainingMs;
    }
  }

  private advance(reason: EndReason, record: SessionRecord | null, completed: boolean, forceStart = false): void {
    const settings = this.deps.getSettings();
    const next = nextPhase(
      // A skipped break must not count as an extra focus session.
      { kind: this.s.kind, focusCountInCycle: this.s.focusCountInCycle },
      settings,
    );
    const auto = next.kind === 'focus' ? settings.autoStartFocus : settings.autoStartBreaks;
    // Auto-start only after a natural completion; skipping always waits for the user.
    this.clearFinishedCycleGoals();
    this.enter(next, forceStart || (completed && auto));
    this.emit({ type: 'phaseEnded', record, reason, snapshot: this.getSnapshot() });
    if (this.s.status === 'running') this.emit({ type: 'phaseStarted', snapshot: this.getSnapshot() });
  }

  /**
   * Call when a phase ends, before entering the next one. After the long break a new cycle starts:
   * its goals are chosen again, except the ones already chosen during the break.
   */
  private clearFinishedCycleGoals(): void {
    if (this.s.kind !== 'longBreak') return;
    if (!this.s.keepCycleGoal) this.s.cycleGoal = '';
    if (!this.s.keepBlockGoal) this.s.blockGoal = '';
  }

  private skippedIdleBreak(): SessionRecord {
    const now = this.deps.clock.now();
    return {
      id: this.deps.newId(),
      kind: this.s.kind,
      startedAt: now,
      endedAt: now,
      plannedSeconds: this.s.plannedSeconds,
      actualSeconds: 0,
      completed: false,
      deviceId: this.deps.deviceId,
      deleted: false,
      updatedAt: now,
      ...this.goalFields(),
    };
  }

  private goalFields(): { cycleGoal?: string; blockGoal?: string } {
    return {
      ...(this.s.cycleGoal ? { cycleGoal: this.s.cycleGoal } : {}),
      ...(this.s.blockGoal ? { blockGoal: this.s.blockGoal } : {}),
    };
  }

  private buildRecord(completed: boolean, early = false): SessionRecord | null {
    if (this.s.startedAt === null || this.s.sessionId === null) return null;
    const now = this.deps.clock.now();
    const endedAt = completed && !early && this.s.endsAt !== null ? Math.min(now, this.s.endsAt) : now;
    const remainingMs =
      this.s.status === 'running' && this.s.endsAt !== null
        ? Math.max(0, this.s.endsAt - now)
        : this.s.remainingMs;
    const actualSeconds = completed && !early
      ? this.s.plannedSeconds
      : Math.max(0, Math.round(this.s.plannedSeconds - remainingMs / 1000));
    // Short accidental focus starts are noise, but a skipped break is always recorded.
    if ((!completed || early) && this.s.kind === 'focus' && actualSeconds < MIN_RECORDED_SECONDS) return null;
    return {
      id: this.s.sessionId,
      kind: this.s.kind,
      startedAt: this.s.startedAt,
      endedAt,
      plannedSeconds: this.s.plannedSeconds,
      actualSeconds,
      completed,
      deviceId: this.deps.deviceId,
      deleted: false,
      updatedAt: now,
      ...this.goalFields(),
    };
  }

  /** After a restart a "running" phase may already be over: close it, never auto-start. */
  private recoverAfterRestart(): void {
    if (this.s.status !== 'running' || this.s.endsAt === null) return;
    if (this.deps.clock.now() < this.s.endsAt) return;
    const record = this.buildRecord(true);
    const next = nextPhase(
      { kind: this.s.kind, focusCountInCycle: this.s.focusCountInCycle },
      this.deps.getSettings(),
    );
    this.clearFinishedCycleGoals();
    this.enter(next, false);
    this.pendingRecovered = record;
  }

  /** Record finished while the app was closed; the host drains it once after construction. */
  private pendingRecovered: SessionRecord | null = null;

  takeRecoveredRecord(): SessionRecord | null {
    const r = this.pendingRecovered;
    this.pendingRecovered = null;
    return r;
  }

  private emit(event: EngineEvent): void {
    for (const l of [...this.listeners]) l(event);
  }
}
