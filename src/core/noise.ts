import type { Ambience } from './types';

export type NoiseKind = Exclude<Ambience, 'off'>;

/** Seconds of the loop's end blended into its start, so the seam cannot be heard. */
const SEAM_SECONDS = 0.5;
/** Same loudness (RMS) for every sound; low enough that peaks rarely reach full scale. */
export const NOISE_RMS = 0.16;

/**
 * One channel of a seamless loop of noise, as samples in -1..1.
 * white: every pitch equally. brown: deep, like a distant waterfall. rain: a soft wash with drops on it.
 */
export function noiseLoop(kind: NoiseKind, seconds: number, sampleRate: number, random: () => number = Math.random): Float32Array {
  const length = Math.max(1, Math.round(seconds * sampleRate));
  const seam = Math.min(Math.round(SEAM_SECONDS * sampleRate), Math.floor(length / 2));
  const raw = generate(kind, length + seam, sampleRate, random);
  // Equal-power blend: what follows the end fades out while the start fades in.
  for (let i = 0; i < seam; i++) {
    const p = (i / seam) * (Math.PI / 2);
    raw[i] = raw[i]! * Math.sin(p) + raw[length + i]! * Math.cos(p);
  }
  return level(raw.subarray(0, length));
}

function generate(kind: NoiseKind, n: number, sampleRate: number, random: () => number): Float32Array {
  const out = new Float32Array(n);
  const white = () => random() * 2 - 1;
  if (kind === 'white') {
    for (let i = 0; i < n; i++) out[i] = white();
    return out;
  }
  if (kind === 'brown') {
    let last = 0;
    for (let i = 0; i < n; i++) out[i] = last = (last + 0.02 * white()) / 1.02;
    return out;
  }
  // Rain: white noise with its lows and highest highs taken off, then about 40 short drops a second.
  let low = 0;
  let wash = 0;
  for (let i = 0; i < n; i++) {
    const w = white();
    low += 0.03 * (w - low);
    wash += 0.35 * (w - low - wash);
    out[i] = wash;
  }
  const drops = Math.round((n / sampleRate) * 40);
  for (let d = 0; d < drops; d++) {
    const at = Math.floor(random() * n);
    const pitch = 1200 + random() * 3200;
    const loud = 0.15 + random() ** 3 * 0.6;
    const len = Math.min(n - at, Math.round(sampleRate * (0.004 + random() * 0.012)));
    for (let i = 0; i < len; i++) out[at + i]! += loud * Math.exp((-5 * i) / len) * Math.sin((2 * Math.PI * pitch * i) / sampleRate);
  }
  return out;
}

function level(x: Float32Array): Float32Array {
  let sum = 0;
  for (const v of x) sum += v * v;
  const gain = NOISE_RMS / (Math.sqrt(sum / x.length) || 1);
  return x.map((v) => Math.max(-1, Math.min(1, v * gain)));
}
