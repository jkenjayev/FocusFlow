import { noiseLoop, type NoiseKind } from '../core/noise';
import type { AmbiencePort } from './ports';

const LOOP_SECONDS = 12;
const FADE_SECONDS = 0.8;

interface Playing {
  kind: NoiseKind;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

/** Plays the focus sounds with Web Audio: made on the device, so nothing is downloaded and it works offline. */
export class WebAmbience implements AmbiencePort {
  private ctx: AudioContext | null = null;
  private now: Playing | null = null;
  private rest: ReturnType<typeof setTimeout> | null = null;
  private readonly loops = new Map<NoiseKind, AudioBuffer>();

  async start(kind: NoiseKind, volume: number): Promise<void> {
    if (this.rest !== null) clearTimeout(this.rest);
    this.rest = null;
    this.ctx ??= new AudioContext();
    const ctx = this.ctx;
    if (ctx.state === 'suspended') await ctx.resume();
    if (this.now?.kind !== kind) {
      this.fadeOut();
      const source = ctx.createBufferSource();
      source.buffer = this.loop(ctx, kind);
      source.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(ctx.destination);
      source.start();
      this.now = { kind, source, gain };
    }
    // Loudness is not linear: squaring makes the slider feel even.
    this.now.gain.gain.setTargetAtTime((Math.min(100, Math.max(0, volume)) / 100) ** 2, ctx.currentTime, FADE_SECONDS / 4);
  }

  async stop(): Promise<void> {
    if (!this.now) return;
    this.fadeOut();
    // Silence costs battery too: put the audio engine to sleep once it has faded out.
    this.rest = setTimeout(() => void this.ctx?.suspend().catch(() => undefined), FADE_SECONDS * 1000 + 200);
  }

  private fadeOut(): void {
    if (!this.now || !this.ctx) return;
    const { source, gain } = this.now;
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, FADE_SECONDS / 4);
    source.stop(this.ctx.currentTime + FADE_SECONDS);
    this.now = null;
  }

  private loop(ctx: AudioContext, kind: NoiseKind): AudioBuffer {
    const cached = this.loops.get(kind);
    if (cached) return cached;
    const buffer = ctx.createBuffer(2, LOOP_SECONDS * ctx.sampleRate, ctx.sampleRate);
    // Two different channels: the sound is around you, not in the middle of your head.
    for (const channel of [0, 1]) buffer.getChannelData(channel).set(noiseLoop(kind, LOOP_SECONDS, ctx.sampleRate));
    this.loops.set(kind, buffer);
    return buffer;
  }
}
