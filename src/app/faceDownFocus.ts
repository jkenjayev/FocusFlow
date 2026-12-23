import type { EngineSnapshot } from '../core/engine';
import { faceDownAction } from '../core/faceDown';
import type { PosturePort, Unlisten } from '../platform/ports';

export interface FaceDownDeps {
  port: PosturePort;
  snapshot: () => EngineSnapshot;
  /** The Focus screen is open: laying the phone down anywhere else means nothing. */
  onFocusScreen: () => boolean;
  start: () => void;
  /** `at`: when the phone was picked up (Unix ms). */
  pause: (at?: number) => void;
}

/** "Put it down to focus": turns the way the phone lies into starting and pausing a focus block. */
export class FaceDownFocus {
  private enabled = false;
  private heldUntil: number | null = null;

  constructor(private readonly d: FaceDownDeps) {}

  listen(): Promise<Unlisten> {
    return this.d.port.onChange((posture, at) => {
      if (!this.enabled) return;
      const action = faceDownAction(posture, this.d.snapshot());
      if (action === 'pause') this.d.pause(at);
      if (action === 'start' && this.d.onFocusScreen()) this.d.start();
    });
  }

  async setEnabled(on: boolean): Promise<void> {
    if (on === this.enabled) return;
    this.enabled = on;
    await this.d.port.watch(on).catch(() => undefined);
    this.timerChanged();
  }

  /** Call after any timer change: the phone stays awake, screen dark, only while a phase runs. */
  timerChanged(): void {
    const until = this.enabled ? this.d.snapshot().endsAt : null;
    if (until === this.heldUntil) return;
    this.heldUntil = until;
    void this.d.port.hold(until).catch(() => undefined);
  }
}
