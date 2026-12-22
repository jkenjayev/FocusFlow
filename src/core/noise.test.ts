import { describe, expect, it } from 'vitest';
import { NOISE_RMS, noiseLoop, type NoiseKind } from './noise';

const RATE = 8000;
function seeded(): () => number {
  let s = 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const make = (kind: NoiseKind) => noiseLoop(kind, 4, RATE, seeded());
const rms = (x: ArrayLike<number>) => Math.sqrt(Array.from(x).reduce((n, v) => n + v * v, 0) / x.length);
/** How fast the signal moves from sample to sample, relative to its loudness: high = bright, low = deep. */
const brightness = (x: Float32Array) => rms(x.slice(1).map((v, i) => v - x[i]!)) / rms(x);

describe('noiseLoop', () => {
  it.each(['white', 'brown', 'rain'] as const)('%s: right length, never clips over full scale, same loudness', (kind) => {
    const x = make(kind);
    expect(x).toHaveLength(4 * RATE);
    expect(x.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
    expect(rms(x)).toBeGreaterThan(NOISE_RMS * 0.95);
    expect(rms(x)).toBeLessThan(NOISE_RMS * 1.05);
  });

  it('brown is deeper than rain, and rain is softer than white', () => {
    expect(brightness(make('brown'))).toBeLessThan(brightness(make('rain')));
    expect(brightness(make('rain'))).toBeLessThan(brightness(make('white')));
  });

  it('loops without a click: the jump from the end to the start is an ordinary step', () => {
    const x = make('brown'); // the deepest one: a jump would stand out the most
    let biggest = 0;
    for (let i = 1; i < x.length; i++) biggest = Math.max(biggest, Math.abs(x[i]! - x[i - 1]!));
    expect(Math.abs(x[0]! - x[x.length - 1]!)).toBeLessThanOrEqual(biggest);
  });
});
