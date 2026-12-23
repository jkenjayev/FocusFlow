import type { Ambience, DeviceSettings } from '../core/types';
import type { AmbiencePort } from '../platform/ports';

/** How long a sound plays when it is chosen while no focus block runs. */
export const PREVIEW_MS = 6000;

type Choice = Pick<DeviceSettings, 'ambience' | 'ambienceVolume'>;

/** The one owner of the focus sound: a focus block plays it, and choosing one outside a block lets you hear it. */
export class Soundscape implements AmbiencePort {
  private previewEnd: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly port: AmbiencePort) {}

  async start(kind: Exclude<Ambience, 'off'>, volume: number): Promise<void> {
    this.cancelPreview();
    await this.port.start(kind, volume);
  }

  async stop(): Promise<void> {
    this.cancelPreview();
    await this.port.stop();
  }

  /** The sound or its volume was changed in the app. */
  async choose(before: Choice, after: Choice, focusRunning: boolean): Promise<void> {
    if (before.ambience === after.ambience && before.ambienceVolume === after.ambienceVolume) return;
    if (after.ambience === 'off') return this.stop();
    await this.start(after.ambience, after.ambienceVolume);
    if (!focusRunning) this.previewEnd = setTimeout(() => void this.stop().catch(() => undefined), PREVIEW_MS);
  }

  private cancelPreview(): void {
    if (this.previewEnd !== null) clearTimeout(this.previewEnd);
    this.previewEnd = null;
  }
}
