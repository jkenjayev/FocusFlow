import { SIGNAL_SOUNDS, type SignalSoundId } from '../core/types';
import type { SoundPort } from './ports';

/** Distinct note patterns per sound id: browser/dev fallback only (the desktop app plays real macOS sounds). */
export function patternFor(id: SignalSoundId): number[] {
  const i = Math.max(0, SIGNAL_SOUNDS.indexOf(id));
  const base = 392 * 2 ** ((i * 3) / 12) % 1100 + 260; // spread across the range
  const shapes = [[1], [1, 1.25], [1, 1.5, 2], [2, 1.5, 1], [1, 1, 1.5]];
  return shapes[i % shapes.length]!.map((m) => base * m);
}

/** WebAudio fallback used outside the desktop app (npm run dev) and as a safety net. */
export class WebAudioSound implements SoundPort {
  private ctx: AudioContext | null = null;

  async play(sound: SignalSoundId, volumePercent: number): Promise<void> {
    if (sound === 'none' || volumePercent <= 0) return;
    try {
      this.ctx ??= new AudioContext();
      const ctx = this.ctx;
      if (ctx.state === 'suspended') await ctx.resume();
      const peak = 0.3 * Math.min(1, volumePercent / 100);
      const t0 = ctx.currentTime + 0.02;
      patternFor(sound).forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = t0 + i * 0.22;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 1);
      });
      await new Promise((r) => setTimeout(r, 300 + patternFor(sound).length * 220));
    } catch {
      /* a signal is a nicety: never break the timer because of it */
    }
  }

  async say(text: string, volumePercent: number): Promise<void> {
    if (volumePercent <= 0 || typeof speechSynthesis === 'undefined') return;
    await new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.volume = Math.min(1, volumePercent / 100);
      u.onend = () => resolve();
      u.onerror = () => resolve();
      speechSynthesis.speak(u);
    });
  }
}
