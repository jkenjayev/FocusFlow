import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebAmbience } from './webAmbience';

const sources: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; loop: boolean }> = [];
const gains: Array<{ gain: { value: number; setTargetAtTime: ReturnType<typeof vi.fn> } }> = [];

const contexts: FakeAudio[] = [];
class FakeAudio {
  state = 'suspended';
  sampleRate = 100;
  currentTime = 1;
  destination = {};
  resume = vi.fn(async () => void (this.state = 'running'));
  suspend = vi.fn(async () => void (this.state = 'suspended'));
  constructor() { contexts.push(this); }
  createBuffer = vi.fn((_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }));
  createBufferSource() {
    const s = { start: vi.fn(), stop: vi.fn(), loop: false, connect: (x: unknown) => x };
    sources.push(s);
    return s;
  }
  createGain() {
    const g = { gain: { value: 1, setTargetAtTime: vi.fn() }, connect: (x: unknown) => x };
    gains.push(g);
    return g;
  }
}

beforeEach(() => vi.stubGlobal('AudioContext', FakeAudio));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  contexts.length = 0;
  sources.length = 0;
  gains.length = 0;
});
const target = (i: number) => gains[i]!.gain.setTargetAtTime.mock.lastCall?.[0] as number;

describe('WebAmbience', () => {
  it('loops the sound and fades it in to the volume', async () => {
    await new WebAmbience().start('rain', 50);
    expect(sources[0]!.loop).toBe(true);
    expect(sources[0]!.start).toHaveBeenCalled();
    expect(gains[0]!.gain.value).toBe(0);
    expect(target(0)).toBeCloseTo(0.25);
  });

  it('a new volume does not restart it, another sound replaces it', async () => {
    const a = new WebAmbience();
    await a.start('rain', 50);
    await a.start('rain', 100);
    expect(sources).toHaveLength(1);
    expect(target(0)).toBe(1);
    await a.start('brown', 100);
    expect(sources).toHaveLength(2);
    expect(sources[0]!.stop).toHaveBeenCalled();
  });

  it('stop fades out once, and is harmless when nothing plays', async () => {
    const a = new WebAmbience();
    await a.stop();
    await a.start('white', 500);
    expect(target(0)).toBe(1); // never louder than full
    await a.stop();
    await a.stop();
    expect(target(0)).toBe(0);
    expect(sources[0]!.stop).toHaveBeenCalledTimes(1);
  });

  it('puts the audio engine to sleep after the fade, unless the sound starts again', async () => {
    vi.useFakeTimers();
    const a = new WebAmbience();
    await a.start('rain', 50);
    await a.stop();
    await a.start('rain', 50);
    await vi.advanceTimersByTimeAsync(5000);
    expect(contexts[0]!.suspend).not.toHaveBeenCalled();
    await a.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(contexts[0]!.state).toBe('suspended');
    await a.start('rain', 50);
    expect(contexts[0]!.state).toBe('running');
  });
});
