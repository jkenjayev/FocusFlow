import { formatClock } from '../core/format';
import { buildLiveTrack } from '../core/liveTrack';
import { type PhaseKind, type SessionRecord, type Settings } from '../core/types';
import type { EngineEvent, EngineSnapshot, TimerEngine } from '../core/engine';
import type { NotifierPort, OverlayPort, SoundPort, TimerLive } from '../platform/ports';
import { getActiveLanguage, t } from '../i18n';
import '../i18n/messages';
import type { FocusEnvironment } from './focusEnvironment';

/** The phase name in the app's language (the `phase.*` messages; `PHASE_LABEL` stays English). */
function phaseLabel(kind: PhaseKind): string {
  switch (kind) {
    case 'focus':
      return t('phase.focus');
    case 'shortBreak':
      return t('phase.shortBreak');
    case 'longBreak':
      return t('phase.longBreak');
  }
}

/** What the phone's Live Update draws for this phase: the cycle track, colours and buttons. */
export function liveFor(snap: EngineSnapshot, s: Settings, running: boolean): TimerLive {
  const track = buildLiveTrack(snap, s);
  const locked = s.breakMode === 'firm' && snap.kind !== 'focus';
  return {
    kind: snap.kind,
    theme: s.theme,
    plannedSeconds: snap.plannedSeconds,
    remainingMs: snap.remainingMs,
    segments: track.segments,
    index: track.index,
    toggleLabel: locked ? '' : running ? t('common.pause') : t('common.resume'),
    skipLabel: locked ? '' : t('common.skip'),
    locked,
  };
}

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
  /**
   * A break ended (ran out or was skipped): the controller shows a quote. Resolves true when a
   * full-screen quote now covers the screen (it replaces the break screen in place).
   */
  onBreakCompleted?: () => Promise<boolean | void> | boolean | void;
}

/**
 * Glue between the pure timer and the outside world. It reacts to engine events by
 * switching the quiet room, showing the break overlay, playing the chime and saving records.
 */
export class Orchestrator {
  private unsubscribe: (() => void) | null = null;
  private chain: Promise<void> = Promise.resolve();
  /** The full-screen quote is up: it stays until the user dismisses it. */
  private quoteUp = false;
  /** True during the synchronous burst of events one `advance()` emits (end, then auto-start). */
  private justEnded = false;

  constructor(private readonly d: OrchestratorDeps) {}

  start(): void {
    this.unsubscribe = this.d.engine.subscribe((e) => {
      // A focus block that starts by itself right after a phase ended (auto-start) must not
      // take down the quote that was just shown; one the user starts later does.
      const autoStarted = e.type === 'phaseStarted' && this.justEnded;
      if (e.type === 'phaseEnded') {
        this.justEnded = true;
        queueMicrotask(() => {
          this.justEnded = false;
        });
      }
      // Serialise side effects so "leave focus" always finishes before "show overlay".
      this.chain = this.chain.then(() => this.handle(e, autoStarted)).catch(() => undefined);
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

  private async handle(e: EngineEvent, autoStarted = false): Promise<void> {
    switch (e.type) {
      case 'phaseStarted':
      case 'resumed':
        await this.enterPhase(e.snapshot, autoStarted);
        break;
      case 'paused':
        // Still the same focus block: Background Sounds keep playing through the pause.
        await this.leavePhase(true, { keepBgSounds: true });
        await this.showNotice(e.snapshot); // "paused, 22:22 left"
        break;
      case 'phaseEnded': {
        this.quoteUp = false;
        // A quote follows every break that ends, whether it ran out or was skipped.
        const breakEnded = (e.reason === 'completed' || e.reason === 'skipped') && e.record !== null && e.record.kind !== 'focus';
        // The break screen stays up for now: the quote screen replaces it in place, so the desktop
        // never shows through while the sound plays or new windows are built.
        await this.leavePhase(!breakEnded);
        if (e.record) this.d.saveRecord(e.record);
        if (breakEnded) {
          this.quoteUp = (await this.d.onBreakCompleted?.()) === true;
          if (!this.quoteUp) await this.d.overlay.hide().catch(() => undefined);
        }
        // The end-of-break signal plays over the quote, not before it.
        if (e.reason === 'completed' && e.record) await this.announce(e.record.kind, e.snapshot);
        break;
      }
    }
    this.d.persist();
  }

  /** Phones: let the OS post the end-of-phase alert even if the app is backgrounded. */
  private async showNotice(snap: EngineSnapshot): Promise<void> {
    const label = phaseLabel(snap.kind);
    const goal = snap.blockGoal ? ` · ${snap.blockGoal}` : '';
    const running = snap.status === 'running' && snap.endsAt !== null;
    await this.d.notifier
      .timerNotice({
        title: `${running ? label : t('runtime.notice.pausedTitle', { label })}${goal}`,
        text: running ? t('runtime.notice.timeLeft') : t('runtime.notice.clockLeft', { time: formatClock(snap.remainingMs / 1000) }),
        endsAt: running ? snap.endsAt : null,
        paused: !running,
        live: liveFor(snap, this.d.getSettings(), running),
      })
      .catch(() => undefined);
  }

  private async scheduleAlert(snap: EngineSnapshot): Promise<void> {
    if (snap.status !== 'running' || snap.endsAt === null) return;
    const focus = snap.kind === 'focus';
    const title = focus ? t('runtime.alert.focusDone.title') : t('runtime.alert.breakDone.title');
    const body = focus ? t('runtime.alert.focusDone.body') : t('runtime.alert.breakDone.body');
    await this.d.notifier.schedule(snap.endsAt, title, body).catch(() => undefined);
  }

  private async enterPhase(snap: EngineSnapshot, autoStarted = false): Promise<void> {
    const s = this.d.getSettings();
    await this.scheduleAlert(snap);
    await this.showNotice(snap);
    if (snap.kind === 'focus') {
      if (!(autoStarted && this.quoteUp)) await this.d.overlay.hide().catch(() => undefined);
      this.d.onWarnings(await this.d.focusEnv.enter(s, snap.endsAt ?? undefined));
      return;
    }
    this.quoteUp = false;
    this.d.onWarnings(await this.d.focusEnv.leave());
    if (s.breakOverlayEnabled && snap.endsAt !== null) {
      await this.d.overlay
        .show({
          kind: snap.kind,
          endsAt: snap.endsAt,
          // Firm mode: the overlay has no skip button at all.
          allowSkip: s.breakMode === 'flexible',
          nextLabel: phaseLabel('focus'),
          theme: s.theme,
          lang: getActiveLanguage(),
          blockGoal: snap.blockGoal,
          cycleGoal: snap.cycleGoal,
        })
        .catch((err) => this.d.onWarnings([t('runtime.breakScreenFailed', { error: String(err) })]));
    }
  }

  private async leavePhase(hideOverlay = true, env: { keepBgSounds?: boolean } = {}): Promise<void> {
    await this.d.notifier.cancelScheduled().catch(() => undefined);
    await this.d.notifier.timerNotice(null).catch(() => undefined);
    this.d.onWarnings(await this.d.focusEnv.leave(env));
    if (hideOverlay) await this.d.overlay.hide().catch(() => undefined);
  }

  /** Signal that a phase is over. Awaited, so the next phase (and its silence) starts after it. */
  private async announce(kind: PhaseKind, next: EngineSnapshot): Promise<void> {
    const s = this.d.getSettings();
    const focusEnded = kind === 'focus';
    const long = next.kind === 'longBreak';
    const title = focusEnded ? t('runtime.alert.focusDone.title') : t('runtime.alert.breakDone.title');
    const body = focusEnded
      ? t(long ? 'runtime.alert.focusDone.longBody' : 'runtime.alert.focusDone.shortBody')
      : t('runtime.alert.breakDone.body');
    void this.d.notifier.notify(title, body).catch(() => undefined);

    if (!s.soundEnabled || s.signalVolume <= 0) return;
    const sound = focusEnded ? s.focusEndSound : s.breakEndSound;
    const speech = focusEnded
      ? t(long ? 'runtime.speech.focusDoneLong' : 'runtime.speech.focusDoneShort')
      : t('runtime.speech.breakDone');
    const play = async () => {
      if (sound !== 'none') await this.d.sound.play(sound, s.signalVolume).catch(() => undefined);
      if (s.voiceAnnouncements) await this.d.sound.say(speech, s.signalVolume).catch(() => undefined);
    };
    // Never let a stuck audio device stall the timer.
    await Promise.race([play(), new Promise<void>((r) => setTimeout(r, SIGNAL_TIMEOUT_MS))]);
  }
}

const SIGNAL_TIMEOUT_MS = 8000;
