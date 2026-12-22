import type { SilenceAccess, SilencePort } from '../platform/ports';

export interface SilenceDeps {
  port: SilencePort;
  /** Saves the "silence notifications" setting. */
  save: (on: boolean) => Promise<void>;
  onAccess: (access: SilenceAccess) => void;
}

/** Turning "silence notifications" on may first need a permission that only the system settings can give. */
export class SilenceControl {
  /** The user turned it on and was sent to the system settings: finish when they come back. */
  private waiting = false;

  constructor(private readonly d: SilenceDeps) {}

  async set(on: boolean): Promise<void> {
    this.waiting = false;
    if (!on) return this.d.save(false);
    const access = await this.read();
    if (access === 'granted') return this.d.save(true);
    if (access === 'unavailable') return;
    this.waiting = true;
    await this.d.port.openSettings().catch(() => undefined);
  }

  /** The app is in front again (or just started). */
  async refresh(): Promise<void> {
    const access = await this.read();
    if (!this.waiting || access !== 'granted') return;
    this.waiting = false;
    await this.d.save(true);
  }

  private async read(): Promise<SilenceAccess> {
    const access = await this.d.port.access().catch(() => 'unavailable' as const);
    this.d.onAccess(access);
    return access;
  }
}
