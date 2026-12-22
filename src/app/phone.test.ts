import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeClock } from '../core/testUtils';
import { createAppStore, isImmersive } from '../state/appStore';
import { AppController } from './controller';
import { PREVIEW_MS } from './soundscape';
import { PHONE_FEATURES, fakePlatform, type FakeEnv } from './testPlatform';

/** What a phone can do that a desktop cannot, through the whole app. */
describe('phone abilities', () => {
  let env: FakeEnv;
  let clock: FakeClock;
  let c: AppController;
  let store: ReturnType<typeof createAppStore>;
  const move = (p: 'down' | 'up', at?: number) => env.postureHandlers.forEach((h) => h(p, at));
  const snap = () => store.getState().snapshot;
  const calls = (prefix: string) => env.calls.filter((x) => x.startsWith(prefix));
  const finishPhase = async () => {
    clock.advance(snap().remainingMs);
    c.tick();
    await c.idle();
  };

  beforeEach(async () => {
    env = fakePlatform(PHONE_FEATURES);
    clock = new FakeClock();
    store = createAppStore();
    c = await AppController.create(env.platform, store, clock);
    await c.createProfile('Me');
  });
  afterEach(() => {
    c.dispose();
    vi.useRealTimers();
  });

  describe('put it down to focus', () => {
    it('laying it down starts the block, picking it up pauses from that moment, laying it down goes on', async () => {
      move('down');
      expect(snap()).toMatchObject({ kind: 'focus', status: 'running' });
      clock.advance(600_000);
      move('up', clock.now() - 2000);
      expect(snap().status).toBe('paused');
      expect(snap().remainingMs).toBe(1_500_000 - 598_000);
      move('down');
      expect(snap().status).toBe('running');
    });

    it('only the open Focus screen starts it, but picking up always pauses', () => {
      c.setTab('todos');
      move('down');
      expect(snap().status).toBe('idle');
      c.start();
      move('up');
      expect(snap().status).toBe('paused');
    });

    it('leaves breaks alone', async () => {
      c.start();
      await finishPhase();
      expect(snap()).toMatchObject({ kind: 'shortBreak', status: 'running' });
      move('up');
      expect(snap().status).toBe('running');
    });

    it('keeps the phone awake exactly while a phase runs', () => {
      c.start();
      const end = snap().endsAt;
      c.pause();
      expect(calls('posture:hold')).toEqual([`posture:hold(${end})`, 'posture:hold(null)']);
    });

    it('can be switched off, and is remembered', async () => {
      expect(calls('posture:watch')).toEqual(['posture:watch(true)']);
      await c.updateSettings({ faceDownFocus: false });
      expect(calls('posture:watch')).toEqual(['posture:watch(true)', 'posture:watch(false)']);
      move('down');
      expect(snap().status).toBe('idle');
      expect(await env.kv.get('device.json')).toContain('"faceDownFocus":false');
    });

    it('does nothing before there is a profile', async () => {
      const fresh = fakePlatform(PHONE_FEATURES);
      const s = createAppStore();
      const other = await AppController.create(fresh.platform, s, clock);
      fresh.postureHandlers.forEach((h) => h('down'));
      expect(s.getState().snapshot.status).toBe('idle');
      other.dispose();
    });

    it('is not asked for on the desktop', async () => {
      const mac = fakePlatform();
      const other = await AppController.create(mac.platform, createAppStore(), clock);
      expect(mac.postureHandlers).toHaveLength(0);
      expect(mac.calls.filter((x) => x.startsWith('posture'))).toEqual([]);
      other.dispose();
    });
  });

  describe('focus sound', () => {
    it('plays during the block and stops for a pause and for the break', async () => {
      await c.updateSettings({ ambience: 'rain', ambienceVolume: 40 });
      env.calls.length = 0;
      c.start();
      await c.idle();
      c.pause();
      await c.idle();
      c.start();
      await c.idle();
      await finishPhase();
      const sound = calls('ambience');
      expect(sound.filter((x) => x.includes('start'))).toEqual(['ambience:start(rain@40)', 'ambience:start(rain@40)']);
      expect(sound.at(-1)).toBe('ambience:stop');
    });

    it('choosing one outside a block plays a short sample', async () => {
      vi.useFakeTimers();
      await c.updateSettings({ ambience: 'brown' });
      expect(calls('ambience')).toEqual(['ambience:start(brown@50)']);
      await vi.advanceTimersByTimeAsync(PREVIEW_MS);
      expect(calls('ambience')).toEqual(['ambience:start(brown@50)', 'ambience:stop']);
    });

    it('switched on in the middle of a block it keeps playing, and still stops with the block', async () => {
      c.start();
      await c.idle();
      vi.useFakeTimers();
      env.calls.length = 0;
      await c.updateSettings({ ambience: 'white' });
      await vi.advanceTimersByTimeAsync(PREVIEW_MS * 2);
      expect(calls('ambience')).toEqual(['ambience:start(white@50)']);
      c.pause();
      await vi.advanceTimersByTimeAsync(0);
      expect(calls('ambience').at(-1)).toBe('ambience:stop');
    });

    it('an unrelated setting does not touch it', async () => {
      await c.updateSettings({ focusMinutes: 30 });
      expect(calls('ambience')).toEqual([]);
    });
  });

  describe('silence notifications', () => {
    it('asks once in the system settings, then finishes by itself when the user comes back', async () => {
      c.setSilence(true);
      await vi.waitFor(() => expect(env.calls).toContain('silence:settings'));
      expect(store.getState().settings.dndDuringFocus).toBe(false);
      env.silence.access = 'granted';
      await (c as unknown as { silence: { refresh(): Promise<void> } }).silence.refresh();
      expect(store.getState()).toMatchObject({ silence: 'granted', settings: { dndDuringFocus: true } });
    });

    it('coming back without allowing it leaves it off', async () => {
      c.setSilence(true);
      await vi.waitFor(() => expect(env.calls).toContain('silence:settings'));
      await (c as unknown as { silence: { refresh(): Promise<void> } }).silence.refresh();
      expect(store.getState().settings.dndDuringFocus).toBe(false);
    });

    it('tells the phone when the block ends, so the silence can never outlive it', async () => {
      const dnd = vi.spyOn(env.platform.focus, 'dndEnable');
      env.silence.access = 'granted';
      c.setSilence(true);
      await vi.waitFor(() => expect(store.getState().settings.dndDuringFocus).toBe(true));
      c.start();
      await c.idle();
      expect(dnd.mock.lastCall?.[2]).toBe(snap().endsAt);
      c.pause();
      await c.idle();
      expect(env.calls).toContain('dnd:off');
    });
  });

  describe('block summary', () => {
    it('shows a finished block until the next one starts', async () => {
      c.setGoals({ blockGoal: 'Tenses' });
      c.start();
      await finishPhase();
      expect(store.getState().finished).toMatchObject({ kind: 'focus', completed: true, blockGoal: 'Tenses' });
      await finishPhase(); // the break
      expect(store.getState().finished).not.toBeNull();
      c.start();
      expect(store.getState().finished).toBeNull();
    });

    it('can be closed, and an abandoned block has none', async () => {
      c.start();
      await finishPhase();
      c.closeSummary();
      expect(store.getState().finished).toBeNull();
      c.skip();
      c.start();
      clock.advance(60_000);
      c.skip();
      expect(store.getState().finished).toBeNull();
    });
  });

  it('a running phase fills the screen until the tab bar is asked for; the next phase fills it again', async () => {
    expect(isImmersive(store.getState())).toBe(false);
    c.start();
    expect(isImmersive(store.getState())).toBe(true);
    c.showMenu();
    expect(isImmersive(store.getState())).toBe(false);
    await finishPhase();
    expect(isImmersive(store.getState())).toBe(true);
    c.setTab('todos');
    expect(isImmersive(store.getState())).toBe(false);
  });
});
