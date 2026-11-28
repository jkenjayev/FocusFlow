import { parseYouTubeLink } from '../core/youtube';
import type { FocusFeatures, FocusPort, PlayerPort } from '../platform/ports';

export interface IntervalApi {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(h: unknown): void;
}

const realInterval: IntervalApi = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>),
};

/** How often hidden apps are hidden again if the user reopens them during focus. */
export const REAPPLY_MS = 20_000;

/**
 * Turns the "quiet room" on for a focus block and back off afterwards:
 * Do Not Disturb, silence, paused music, hidden distracting apps, and the optional focus
 * soundscape (a YouTube link and/or macOS Background Sounds).
 * A failing feature never stops the others or the timer: failures come back as warnings.
 */
export class FocusEnvironment {
  private active = false;
  private reapply: unknown = null;
  private dndOn = false;
  private bgSoundsOn = false;
  private musicOn = false;

  constructor(
    private readonly port: FocusPort,
    private readonly timers: IntervalApi = realInterval,
    private readonly player?: PlayerPort,
  ) {}

  get isActive(): boolean {
    return this.active;
  }

  /**
   * The user stopped the music themselves (the player is closed). Do not try to pause it when this
   * focus block ends; the next block starts it again.
   */
  forgetMusic(): void {
    this.musicOn = false;
  }

  async enter(f: FocusFeatures): Promise<string[]> {
    if (this.active) return [];
    this.active = true;
    const warnings: string[] = [];
    const attempt = async (label: string, fn: () => Promise<unknown>) => {
      try {
        await fn();
      } catch (e) {
        warnings.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
      }
    };

    if (f.dndDuringFocus) {
      await attempt('Do Not Disturb', async () => {
        await this.port.dndEnable(f.dndShortcutOn, f.dndShortcutOff);
        this.dndOn = true;
      });
    }
    if (f.pauseMusicDuringFocus) await attempt('Pause music', () => this.port.mediaPause());
    // Focus music is the sound the user asked for: muting the Mac would silence it, so it wins.
    const wantsMusic = f.focusMusicEnabled && this.player !== undefined;
    if (f.muteAudioDuringFocus && !wantsMusic) await attempt('Mute sound', () => this.port.audioSilence());
    if (f.bgSoundsDuringFocus) {
      await attempt('Background Sounds', async () => {
        await this.port.bgSoundsEnable(f.bgSoundsShortcutOn, f.bgSoundsShortcutOff);
        this.bgSoundsOn = true;
      });
    }
    if (wantsMusic && this.player) {
      const player = this.player;
      await attempt('Focus music', async () => {
        const src = parseYouTubeLink(f.focusMusicUrl);
        if (!src) throw new Error('add a valid YouTube link in Settings');
        await player.start(src, f.focusMusicVolume);
        this.musicOn = true;
      });
    }
    if (f.blockedApps.length > 0) {
      const hide = () => this.port.appsHide(f.blockedApps, f.blockedAppsAction === 'quit');
      await attempt('Hide apps', hide);
      this.reapply = this.timers.setInterval(() => {
        void hide().catch(() => undefined);
      }, REAPPLY_MS);
    }
    return warnings;
  }

  async leave(): Promise<string[]> {
    if (!this.active) return [];
    this.active = false;
    if (this.reapply !== null) this.timers.clearInterval(this.reapply);
    this.reapply = null;
    const warnings: string[] = [];
    // Always try: audioRestore is a no-op unless we muted something.
    try {
      await this.port.audioRestore();
    } catch (e) {
      warnings.push(`Restore sound: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (this.musicOn && this.player) {
      this.musicOn = false;
      try {
        // Pause, do not stop: the next focus block resumes the same track.
        await this.player.pause();
      } catch (e) {
        warnings.push(`Focus music off: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (this.bgSoundsOn) {
      this.bgSoundsOn = false;
      try {
        await this.port.bgSoundsDisable();
      } catch (e) {
        warnings.push(`Background Sounds off: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (this.dndOn) {
      this.dndOn = false;
      try {
        await this.port.dndDisable();
      } catch (e) {
        warnings.push(`Do Not Disturb off: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return warnings;
  }
}
