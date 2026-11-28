import { formatClock } from '../core/format';
import { PHASE_LABEL, type PhaseKind, type SessionRecord, type Settings } from '../core/types';
import type { EngineEvent, EngineSnapshot, TimerEngine } from '../core/engine';
import type { NotifierPort, OverlayPort, SoundPort } from '../platform/ports';
import type { FocusEnvironment } from './focusEnvironment';

export interface OrchestratorDeps {
  engine: TimerEngine;
  focusEnv: FocusEnvironment;
  overlay: OverlayPort;
  notifier: NotifierPort;
  sound: SoundPort;
  getSettings: () => Settings;
  /** A finished/interrupted phase must be stored locally (and queued for sync). */
  saveRecord: (r: SessionRecord) => void;
  /** Called after every state change worth persisting (engine snapshot). */
  persist: () => void;
  onWarnings: (w: string[]) => void;
  /** A break ended (ran out or was skipped): the controller shows a quote. */
  onBreakCompleted?: () => Promise<void> | void;
}

/**
 * Glue between the pure timer and the outside world. It reacts to engine events by
 * switching the quiet room, showing the break overlay, playing the chime and saving records.
 */
export class Orchestrator {
  private unsubscribe: (() => void) | null = null;
  private chain: Promise<void> = Promise.resolve();

  constructor(private readonly d: OrchestratorDeps) {}

  start(): void {
    this.unsubscribe = this.d.engine.subscribe((e) => {
      // Serialise side effects so "leave focus" always finishes before "show overlay".
      this.chain = this.chain.then(() => this.handle(e)).catch(() => undefined);
    });
    // App launched in the middle of a running phase: re-apply its environment.
    const snap = this.d.engine.getSnapshot();
    if (snap.status === 'running') {
      this.chain = this.chain.then(() => this.enterPhase(snap)).catch(() => undefined);
    }
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** Resolves once all queued side effects have run (used by tests and shutdown). */
  idle(): Promise<void> {
    return this.chain;
  }

  private async handle(e: EngineEvent): Promise<void> {
    switch (e.type) {
      case 'phaseStarted':
      case 'resumed':
        await this.enterPhase(e.snapshot);
        break;
      case 'paused':
        await this.leavePhase();
        await this.showNotice(e.snapshot); // "paused, 22:22 left"
        break;
      case 'phaseEnded':
        await this.leavePhase();
        if (e.record) this.d.saveRecord(e.record);
        if (e.reason === 'completed' && e.record) await this.announce(e.record.kind, e.snapshot);
        // A quote follows every break that ends, whether it ran out or was skipped.
        if ((e.reason === 'completed' || e.reason === 'skipped') && e.record && e.record.kind !== 'focus') await this.d.onBreakCompleted?.();
        break;
    }
    this.d.persist();
  }

  /** Phones: let the OS post the end-of-phase alert even if the app is backgrounded. */
  private async showNotice(snap: EngineSnapshot): Promise<void> {
    const label = PHASE_LABEL[snap.kind];
    const goal = snap.blockGoal ? ` · ${snap.blockGoal}` : '';
    const running = snap.status === 'running' && snap.endsAt !== null;
    await this.d.notifier
      .timerNotice({
        title: `${label}${running ? '' : ' · paused'}${goal}`,
        text: running ? 'Time left' : `${formatClock(snap.remainingMs / 1000)} left`,
        endsAt: running ? snap.endsAt : null,
        paused: !running,
      })
      .catch(() => undefined);
  }

  private async scheduleAlert(snap: EngineSnapshot): Promise<void> {
    if (snap.status !== 'running' || snap.endsAt === null) return;
    const focus = snap.kind === 'focus';
    const title = focus ? 'Focus session complete' : 'Break is over';
    const body = focus ? 'Time for a break.' : 'Ready for the next focus session?';
    await this.d.notifier.schedule(snap.endsAt, title, body).catch(() => undefined);
  }

  private async enterPhase(snap: EngineSnapshot): Promise<void> {
    const s = this.d.getSettings();
    await this.scheduleAlert(snap);
    await this.showNotice(snap);
    if (snap.kind === 'focus') {
      await this.d.overlay.hide().catch(() => undefined);
      this.d.onWarnings(await this.d.focusEnv.enter(s));
      return;
    }
    this.d.onWarnings(await this.d.focusEnv.leave());
    if (s.breakOverlayEnabled && snap.endsAt !== null) {
      await this.d.overlay
        .show({
          kind: snap.kind,
          endsAt: snap.endsAt,
          // Firm mode: the overlay has no skip button at all.
          allowSkip: s.breakMode === 'flexible',
          nextLabel: PHASE_LABEL.focus,
          theme: s.theme,
          blockGoal: snap.blockGoal,
          cycleGoal: snap.cycleGoal,
        })
        .catch((err) => this.d.onWarnings([`Break screen: ${String(err)}`]));
    }
  }

  private async leavePhase(): Promise<void> {
    await this.d.notifier.cancelScheduled().catch(() => undefined);
    await this.d.notifier.timerNotice(null).catch(() => undefined);
    this.d.onWarnings(await this.d.focusEnv.leave());
    await this.d.overlay.hide().catch(() => undefined);
  }

  /** Signal that a phase is over. Awaited, so the next phase (and its silence) starts after it. */
  private async announce(kind: PhaseKind, next: EngineSnapshot): Promise<void> {
    const s = this.d.getSettings();
    const focusEnded = kind === 'focus';
    const title = focusEnded ? 'Focus session complete' : 'Break is over';
    const body = focusEnded
      ? `Time for a ${next.kind === 'longBreak' ? 'long' : 'short'} break.`
      : 'Ready for the next focus session?';
    void this.d.notifier.notify(title, body).catch(() => undefined);

    if (!s.soundEnabled || s.signalVolume <= 0) return;
    const sound = focusEnded ? s.focusEndSound : s.breakEndSound;
    const speech = focusEnded
      ? `Focus complete. Time for a ${next.kind === 'longBreak' ? 'long' : 'short'} break.`
      : 'Break over. Time to focus.';
    const play = async () => {
      if (sound !== 'none') await this.d.sound.play(sound, s.signalVolume).catch(() => undefined);
      if (s.voiceAnnouncements) await this.d.sound.say(speech, s.signalVolume).catch(() => undefined);
    };
    // Never let a stuck audio device stall the timer.
    await Promise.race([play(), new Promise<void>((r) => setTimeout(r, SIGNAL_TIMEOUT_MS))]);
  }
}

const SIGNAL_TIMEOUT_MS = 8000;
