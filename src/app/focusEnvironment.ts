import { parseYouTubeLink } from '../core/youtube';
import { t } from '../i18n';
import '../i18n/messages';
import type { AmbiencePort, FocusFeatures, FocusPort, PlayerPort } from '../platform/ports';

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
    private readonly ambience?: AmbiencePort,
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

  /** `until` (epoch ms): when this focus block ends. */
  async enter(f: FocusFeatures, until?: number): Promise<string[]> {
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
      await attempt(t('runtime.focus.dnd'), async () => {
        await this.port.dndEnable(f.dndShortcutOn, f.dndShortcutOff, until);
        this.dndOn = true;
      });
    }
    if (f.pauseMusicDuringFocus) await attempt(t('runtime.focus.pauseMusic'), () => this.port.mediaPause());
    // Focus music is the sound the user asked for: muting the Mac would silence it, so it wins.
    const wantsMusic = f.focusMusicEnabled && this.player !== undefined;
    if (f.muteAudioDuringFocus && !wantsMusic) await attempt(t('runtime.focus.muteSound'), () => this.port.audioSilence());
    if (f.bgSoundsDuringFocus && !this.bgSoundsOn) {
      await attempt(t('runtime.focus.bgSounds'), async () => {
        await this.port.bgSoundsEnable(f.bgSoundsShortcutOn, f.bgSoundsShortcutOff);
        this.bgSoundsOn = true;
      });
    } else if (!f.bgSoundsDuringFocus && this.bgSoundsOn) {
      // Kept on through a pause, then the setting was turned off before resuming.
      await attempt(t('runtime.focus.bgSoundsOff'), () => this.turnBgSoundsOff());
    }
    if (wantsMusic && this.player) {
      const player = this.player;
      await attempt(t('runtime.focus.music'), async () => {
        const src = parseYouTubeLink(f.focusMusicUrl);
        if (!src) throw new Error(t('runtime.focus.badMusicLink'));
        await player.start(src, f.focusMusicVolume);
        this.musicOn = true;
      });
    }
    const { ambience } = f;
    if (ambience !== 'off') await attempt(t('runtime.focus.ambience'), async () => this.ambience?.start(ambience, f.ambienceVolume));
    if (f.blockedApps.length > 0) {
      const hide = () => this.port.appsHide(f.blockedApps, f.blockedAppsAction === 'quit');
      await attempt(t('runtime.focus.hideApps'), hide);
      this.reapply = this.timers.setInterval(() => {
        void hide().catch(() => undefined);
      }, REAPPLY_MS);
    }
    return warnings;
  }

  /**
   * Ends the quiet room. A pause passes `keepBgSounds`: Background Sounds stay on (the user is still
   * in their focus block) and are not run again on resume; a break, reset or skip turns them off.
   */
  async leave(opts: { keepBgSounds?: boolean } = {}): Promise<string[]> {
    if (!this.active) {
      // Paused with the sounds kept on, then the block ended without resuming.
      if (opts.keepBgSounds || !this.bgSoundsOn) return [];
      try {
        await this.turnBgSoundsOff();
        return [];
      } catch (e) {
        return [`${t('runtime.focus.bgSoundsOff')}: ${e instanceof Error ? e.message : String(e)}`];
      }
    }
    this.active = false;
    if (this.reapply !== null) this.timers.clearInterval(this.reapply);
    this.reapply = null;
    const warnings: string[] = [];
    // Always try: audioRestore is a no-op unless we muted something.
    try {
      await this.port.audioRestore();
    } catch (e) {
      warnings.push(`${t('runtime.focus.restoreSound')}: ${e instanceof Error ? e.message : String(e)}`);
    }
    // Always: it may have been switched on in the middle of the block.
    await this.ambience?.stop().catch(() => undefined);
    if (this.musicOn && this.player) {
      this.musicOn = false;
      try {
        // Pause, do not stop: the next focus block resumes the same track.
        await this.player.pause();
      } catch (e) {
        warnings.push(`${t('runtime.focus.musicOff')}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (this.bgSoundsOn && !opts.keepBgSounds) {
      try {
        await this.turnBgSoundsOff();
      } catch (e) {
        warnings.push(`${t('runtime.focus.bgSoundsOff')}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (this.dndOn) {
      this.dndOn = false;
      try {
        await this.port.dndDisable();
      } catch (e) {
        warnings.push(`${t('runtime.focus.dndOff')}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return warnings;
  }

  private async turnBgSoundsOff(): Promise<void> {
    this.bgSoundsOn = false;
    await this.port.bgSoundsDisable();
  }
}
