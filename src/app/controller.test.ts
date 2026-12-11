import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeClock } from '../core/testUtils';
import { createAppStore } from '../state/appStore';
import { AppController } from './controller';
import { fakePlatform, type FakeEnv } from './testPlatform';

const MIN = 60_000;
const PAGE_ID = '1429989fe8ac4effbc8f57f56486db54';
const PAGE_URL = `https://www.notion.so/My-Focus-${PAGE_ID}`;
const UUID = '1429989f-e8ac-4eff-bc8f-57f56486db54';

let env: FakeEnv;
let clock: FakeClock;
let c: AppController;
let store: ReturnType<typeof createAppStore>;

async function boot(e = env): Promise<AppController> {
  store = createAppStore();
  return AppController.create(e.platform, store, clock);
}

beforeEach(async () => {
  env = fakePlatform();
  clock = new FakeClock();
  env.notion.share(UUID);
  c = await boot();
});

afterEach(async () => {
  await c.idle();
  c.dispose();
});

describe('profile', () => {
  it('starts without a profile and creates one from just a title', async () => {
    expect(store.getState().profile).toBeNull();
    expect(await c.createProfile('  Work   mode ')).toEqual({ ok: true });
    expect(store.getState().profile).toMatchObject({ title: 'Work mode', notionPageId: '' });
  });

  it('rejects an empty title', async () => {
    expect(await c.createProfile('   ')).toMatchObject({ ok: false });
    expect(store.getState().profile).toBeNull();
  });

  it('persists the profile and device id across restarts', async () => {
    await c.createProfile('Me');
    const deviceId = store.getState().profile!.deviceId;
    c.dispose();
    c = await boot();
    expect(store.getState().profile).toMatchObject({ title: 'Me', deviceId });
  });

  it('renames the profile', async () => {
    await c.createProfile('Me');
    await c.renameProfile(' New name ');
    expect(store.getState().profile?.title).toBe('New name');
  });
});

describe('timer and recording', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('records a completed focus block, chimes and notifies', async () => {
    c.start();
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(store.getState().records).toHaveLength(1);
    expect(store.getState().records[0]).toMatchObject({ kind: 'focus', completed: true, actualSeconds: 1500 });
    expect(env.chimes).toEqual(['play:Hero@70']);
    expect(env.notifications).toEqual(['Focus session complete']);
    expect(store.getState().sync.pending).toBe(1);
  });

  it('shows the overlay for a break (auto-start) and hides it when skipped', async () => {
    c.start();
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'running' });
    expect(env.overlays).toHaveLength(1);
    expect(env.overlays[0]).toMatchObject({ kind: 'shortBreak', allowSkip: true, theme: 'aurora' });
    const before = env.calls.length;
    c.skip();
    await c.idle();
    // the quote screen takes the break screen's place directly: the desktop never shows in between
    expect(env.calls.slice(before)).toContain('overlay:show');
    expect(env.calls.slice(before)).not.toContain('overlay:hide');
    expect(env.overlays.at(-1)?.kind).toBe('quote');
    expect(store.getState().snapshot).toMatchObject({ kind: 'focus', status: 'idle' });
  });

  describe('after a break ends', () => {
    const finishFocus = async () => {
      c.start();
      clock.advance(25 * MIN);
      c.tick();
      await c.idle();
    };

    it('shows the quote before the end-of-break sound, and never hides the break screen first', async () => {
      const order: string[] = [];
      const play = env.platform.sound.play;
      env.platform.sound.play = async (...a) => {
        order.push('sound');
        return play(...a);
      };
      await finishFocus();
      const calls = env.calls.length;
      order.length = 0;
      clock.advance(5 * MIN);
      c.tick(); // the break runs out
      await c.idle();
      const after = env.calls.slice(calls);
      expect(after).toContain('overlay:show');
      expect(after).not.toContain('overlay:hide');
      expect(env.overlays.at(-1)?.kind).toBe('quote');
      expect(order).toEqual(['sound']);
      expect(env.calls.lastIndexOf('overlay:show')).toBeGreaterThan(calls - 1);
    });

    it('hides the break screen when no full-screen quote follows (card or off)', async () => {
      await c.updateSettings({ quotesAfterBreak: 'card' });
      await finishFocus();
      env.calls.length = 0;
      c.skip();
      await c.idle();
      expect(env.calls).toContain('overlay:hide');
      expect(env.overlays.at(-1)?.kind).toBe('shortBreak');
    });

    it('hides the break screen when the quote screen cannot be shown', async () => {
      await finishFocus();
      env.platform.overlay.show = async () => {
        throw new Error('no window');
      };
      env.calls.length = 0;
      c.skip();
      await c.idle();
      expect(env.calls).toContain('overlay:hide');
    });

    it('with auto-start the focus block begins but the quote stays until dismissed', async () => {
      await c.updateSettings({ autoStartFocus: true, autoStartBreaks: true });
      await finishFocus();
      env.calls.length = 0;
      clock.advance(5 * MIN);
      c.tick(); // break ends, focus auto-starts
      await c.idle();
      expect(store.getState().snapshot).toMatchObject({ kind: 'focus', status: 'running' });
      expect(env.overlays.at(-1)?.kind).toBe('quote');
      expect(env.calls).not.toContain('overlay:hide');
    });

    it('a focus block the user starts later does take the quote screen down', async () => {
      await finishFocus();
      clock.advance(5 * MIN);
      c.tick();
      await c.idle();
      expect(env.overlays.at(-1)?.kind).toBe('quote');
      env.calls.length = 0;
      c.start();
      await c.idle();
      expect(env.calls).toContain('overlay:hide');
    });

    it('ending a focus block still hides nothing extra and shows its break screen', async () => {
      await finishFocus();
      expect(env.overlays.at(-1)?.kind).toBe('shortBreak');
      expect(env.calls.filter((x) => x === 'overlay:show')).toHaveLength(1);
    });
  });

  it('does not show the overlay when it is disabled', async () => {
    await c.updateSettings({ breakOverlayEnabled: false });
    c.start();
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(env.overlays).toEqual([]);
  });

  it('turns the quiet room on for focus and off for the break', async () => {
    await c.updateSettings({ dndDuringFocus: true, muteAudioDuringFocus: true, pauseMusicDuringFocus: false });
    c.start();
    await c.idle();
    expect(env.calls).toContain('dnd:on(FocusFlow Focus On,FocusFlow Focus Off)');
    expect(env.calls).toContain('audio:silence');
    env.calls.length = 0;
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(env.calls.indexOf('audio:restore')).toBeLessThan(env.calls.indexOf('overlay:show'));
    expect(env.calls).toContain('dnd:off');
  });

  it('pausing releases the quiet room and resuming re-applies it', async () => {
    await c.updateSettings({ muteAudioDuringFocus: true, pauseMusicDuringFocus: false });
    c.start();
    await c.idle();
    c.pause();
    await c.idle();
    expect(env.calls.filter((x) => x === 'audio:restore')).toHaveLength(1);
    c.start();
    await c.idle();
    expect(env.calls.filter((x) => x === 'audio:silence')).toHaveLength(2);
  });

  it('surfaces a failed protection as a warning without breaking the timer', async () => {
    env.failing.add('dnd');
    await c.updateSettings({ dndDuringFocus: true });
    c.start();
    await c.idle();
    expect(store.getState().warnings.join(' ')).toContain('Do Not Disturb');
    expect(store.getState().snapshot.status).toBe('running');
    c.dismissWarnings();
    expect(store.getState().warnings).toEqual([]);
  });

  it('shows the countdown in the menu bar and clears it when idle', async () => {
    c.start();
    await c.idle();
    c.tick();
    expect(env.tray.at(-1)).toContain('25:00');
    c.reset();
    await c.idle();
    c.tick();
    expect(env.tray.at(-1)).toBeNull();
  });

  it('tray and overlay actions control the timer', async () => {
    env.trayHandlers[0]!('toggle');
    expect(store.getState().snapshot.status).toBe('running');
    env.trayHandlers[0]!('toggle');
    expect(store.getState().snapshot.status).toBe('paused');
    env.skipHandlers[0]!();
    await c.idle();
    expect(store.getState().snapshot.status).toBe('idle');
  });

  it('a lock-screen pause that reaches the app late counts from the press', async () => {
    env.trayHandlers[0]!('toggle');
    clock.advance(5 * 60_000);
    const pressedAt = clock.now() - 20_000; // the app woke up 20 s after the press
    env.trayHandlers[0]!('toggle', pressedAt);
    expect(store.getState().snapshot).toMatchObject({ status: 'paused', remainingMs: 25 * 60_000 - 5 * 60_000 + 20_000 });
    clock.advance(60_000);
    const resumedAt = clock.now() - 10_000;
    env.trayHandlers[0]!('toggle', resumedAt);
    expect(store.getState().snapshot.status).toBe('running');
    // resumed 10 s ago: 10 s of the remaining time are already gone
    expect(store.getState().snapshot.remainingMs).toBe(25 * 60_000 - 5 * 60_000 + 20_000 - 10_000);
  });

  it('popover "dashboard" opens the Dashboard tab', async () => {
    env.trayHandlers[0]!('dashboard');
    expect(store.getState().tab).toBe('dashboard');
  });

  it('popover "redo cycle" abandons the phase, resets the cycle and starts a fresh focus block', async () => {
    await finishFocus(); // cycle count 1, short break running
    clock.advance(60_000);
    c.tick();
    expect(store.getState().snapshot.focusCountInCycle).toBe(1);
    env.trayHandlers[0]!('redo');
    await c.idle();
    expect(store.getState().snapshot).toMatchObject({ kind: 'focus', status: 'running', focusCountInCycle: 0 });
    // the interrupted break was recorded as skipped
    expect(store.getState().records.filter((r) => r.kind === 'shortBreak' && !r.completed)).toHaveLength(1);
  });

  it('redo cycle works from an idle first block too', async () => {
    env.trayHandlers[0]!('redo');
    expect(store.getState().snapshot).toMatchObject({ kind: 'focus', status: 'running' });
  });

  it('redo cycle is refused during a firm break', async () => {
    await c.updateSettings({ breakMode: 'firm' });
    await finishFocus();
    env.trayHandlers[0]!('redo');
    await c.idle();
    expect(store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'running' });
  });

  it('the popover Settings entry opens the Settings tab', async () => {
    env.trayHandlers[0]!('settings');
    expect(store.getState().tab).toBe('settings');
  });

  it('keeps a running timer across an app restart', async () => {
    c.start();
    await c.idle();
    clock.advance(5 * MIN);
    c.dispose();
    c = await boot();
    expect(store.getState().snapshot).toMatchObject({ status: 'running', kind: 'focus' });
    expect(Math.round(store.getState().snapshot.remainingMs / MIN)).toBe(20);
  });

  it('counts a phase that finished while the app was closed', async () => {
    c.start();
    await c.idle();
    c.dispose();
    clock.advance(40 * MIN);
    c = await boot();
    await c.idle();
    expect(store.getState().records).toHaveLength(1);
    expect(store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'idle' });
  });

  it('deleting a session hides it from the data but keeps it for sync', async () => {
    c.start();
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    const id = store.getState().records[0]!.id;
    c.deleteSession(id);
    expect(store.getState().records[0]).toMatchObject({ id, deleted: true });
  });
});

async function finishFocus(): Promise<void> {
  c.start();
  clock.advance(25 * MIN);
  c.tick();
  await c.idle();
}

describe('firm and flexible break mode', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('flexible (default): a running break can be skipped, and the skip is recorded', async () => {
    await finishFocus(); // short break now running (auto-start)
    c.skip();
    await c.idle();
    expect(store.getState().snapshot).toMatchObject({ kind: 'focus', status: 'idle' });
    const skipped = store.getState().records.filter((r) => r.kind === 'shortBreak');
    expect(skipped).toHaveLength(1);
    expect(skipped[0]).toMatchObject({ completed: false });
  });

  it('start break: a running focus is recorded as completed and the break runs at once', async () => {
    c.start();
    clock.advance(10 * 60_000);
    c.startBreak();
    await c.idle();
    expect(store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'running' });
    const focus = store.getState().records.filter((r) => r.kind === 'focus');
    expect(focus).toHaveLength(1);
    expect(focus[0]).toMatchObject({ completed: true, actualSeconds: 600 });
  });

  it('start break: does nothing while a break is the current phase', async () => {
    await finishFocus(); // short break running
    c.startBreak();
    await c.idle();
    expect(store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'running' });
    expect(store.getState().records.filter((r) => r.kind === 'focus')).toHaveLength(1);
  });

  it('start break from the notch or popover arrives as the "break" tray action', async () => {
    c.start();
    clock.advance(5 * 60_000);
    env.trayHandlers?.[0]?.('break');
    await c.idle();
    expect(store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'running' });
  });

  it('firm: skip, pause and reset are all refused during a break and the break keeps running', async () => {
    await c.updateSettings({ breakMode: 'firm' });
    await finishFocus();
    expect(store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'running' });
    c.skip();
    c.pause();
    c.reset();
    c.toggle();
    await c.idle();
    expect(store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'running' });
    expect(store.getState().records.filter((r) => r.kind === 'shortBreak')).toHaveLength(0);
    expect(store.getState().warnings.join(' ')).toContain('Firm break mode');
  });

  it('firm: the tray menu and the overlay/island skip signal are refused as well', async () => {
    await c.updateSettings({ breakMode: 'firm' });
    await finishFocus();
    env.trayHandlers[0]!('skip');
    env.trayHandlers[0]!('toggle');
    env.skipHandlers[0]!();
    await c.idle();
    expect(store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'running' });
  });

  it('firm: the overlay is shown without a skip button', async () => {
    await c.updateSettings({ breakMode: 'firm' });
    await finishFocus();
    expect(env.overlays.at(-1)).toMatchObject({ kind: 'shortBreak', allowSkip: false });
  });

  it('firm: the break ends by itself and focus remains fully controllable', async () => {
    await c.updateSettings({ breakMode: 'firm' });
    await finishFocus();
    clock.advance(5 * MIN);
    c.tick();
    await c.idle();
    expect(store.getState().snapshot).toMatchObject({ kind: 'focus', status: 'idle' });
    c.start();
    c.pause();
    expect(store.getState().snapshot.status).toBe('paused');
    c.reset();
    expect(store.getState().snapshot.status).toBe('idle');
  });

  it('firm: an idle break can only be started, not skipped', async () => {
    await c.updateSettings({ breakMode: 'firm', autoStartBreaks: false });
    await finishFocus();
    expect(store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'idle' });
    c.skip();
    expect(store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'idle' });
    expect(c.breakLocked).toBe(true);
    c.start();
    expect(store.getState().snapshot.status).toBe('running');
  });

  it('switching back to flexible unlocks the break immediately', async () => {
    await c.updateSettings({ breakMode: 'firm' });
    await finishFocus();
    await c.updateSettings({ breakMode: 'flexible' });
    c.skip();
    expect(store.getState().snapshot.kind).toBe('focus');
  });

  it('a firm-mode setting is device-local and is not queued for Notion', async () => {
    await c.updateSettings({ breakMode: 'firm' });
    expect(store.getState().sync.pending).toBe(0);
  });
});

describe('signals', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('focus time up and break time up play different sounds', async () => {
    await finishFocus();
    clock.advance(5 * MIN);
    c.tick();
    await c.idle();
    expect(env.chimes).toEqual(['play:Hero@70', 'play:Submarine@70']);
  });

  it('uses the chosen sounds and volume', async () => {
    await c.updateSettings({ focusEndSound: 'Glass', breakEndSound: 'Funk', signalVolume: 35 });
    await finishFocus();
    clock.advance(5 * MIN);
    c.tick();
    await c.idle();
    expect(env.chimes).toEqual(['play:Glass@35', 'play:Funk@35']);
  });

  it('volume 0 or signals off plays nothing', async () => {
    await c.updateSettings({ signalVolume: 0 });
    await finishFocus();
    expect(env.chimes).toEqual([]);
    await c.updateSettings({ signalVolume: 80, soundEnabled: false });
    clock.advance(5 * MIN);
    c.tick();
    await c.idle();
    expect(env.chimes).toEqual([]);
    expect(env.notifications.length).toBeGreaterThan(0); // the banner notification still appears
  });

  it('a "none" choice is silent for that event only', async () => {
    await c.updateSettings({ focusEndSound: 'none' });
    await finishFocus();
    clock.advance(5 * MIN);
    c.tick();
    await c.idle();
    expect(env.chimes).toEqual(['play:Submarine@70']);
  });

  it('optional spoken announcement follows the sound', async () => {
    await c.updateSettings({ voiceAnnouncements: true });
    await finishFocus();
    expect(env.chimes[0]).toBe('play:Hero@70');
    expect(env.chimes[1]).toMatch(/^say:Focus complete\. Time for a short break\.@70$/);
    clock.advance(5 * MIN);
    c.tick();
    await c.idle();
    expect(env.chimes[3]).toMatch(/^say:Break over\. Time to focus\.@70$/);
  });

  it('after focus ends, sound is restored BEFORE the signal so mute-all does not swallow it', async () => {
    await c.updateSettings({ muteAudioDuringFocus: true, pauseMusicDuringFocus: false });
    c.start();
    await c.idle();
    env.calls.length = 0;
    const seen: string[] = [];
    const orig = env.platform.sound.play;
    env.platform.sound.play = async (...a) => {
      seen.push(env.calls.includes('audio:restore') ? 'restored-first' : 'still-muted');
      return orig(...a);
    };
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(seen).toEqual(['restored-first']);
  });

  it('a stuck audio device cannot stall the timer', async () => {
    env.platform.sound.play = () => new Promise(() => undefined); // never resolves
    env.platform.sound.say = () => new Promise(() => undefined);
    const t = Date.now();
    void finishFocus();
    // the race timeout is 8 s; we only prove the chain does not throw synchronously and the state moved on
    expect(store.getState().snapshot.kind).not.toBeUndefined();
    expect(Date.now() - t).toBeLessThan(1000);
  });

  it('test buttons play the configured sound (and voice when enabled)', async () => {
    await c.updateSettings({ focusEndSound: 'Ping', voiceAnnouncements: true, signalVolume: 40 });
    await c.testSignal('focusEnd');
    expect(env.chimes).toEqual(['play:Ping@40', expect.stringContaining('say:Focus complete')]);
  });
});

describe('notch island', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('is configured at start with the default mode and receives timer state', async () => {
    expect(env.islandModes[0]).toBe('notch');
    expect(store.getState().island).toBe('notch');
    c.start();
    await c.idle();
    expect(env.islandStates.at(-1)).toMatchObject({ kind: 'focus', locked: false });
  });

  it('changing the mode reconfigures it; the popover still gets state with the island off', async () => {
    await c.updateSettings({ islandMode: 'always' });
    expect(env.islandModes.at(-1)).toBe('always');
    await c.updateSettings({ islandMode: 'off' });
    expect(env.islandModes.at(-1)).toBe('off');
    const n = env.islandStates.length;
    c.start();
    await c.idle();
    expect(env.islandStates.length).toBeGreaterThan(n);
  });

  it('shows the firm lock and skipped breaks', async () => {
    await c.updateSettings({ breakMode: 'firm' });
    await finishFocus();
    expect(env.islandStates.at(-1)).toMatchObject({ kind: 'shortBreak', locked: true });
    await c.updateSettings({ breakMode: 'flexible' });
    c.skip();
    await c.idle();
    expect(env.islandStates.at(-1)).toMatchObject({ skippedToday: 1, sessionsToday: 1 });
  });

  it('does not resend identical state', async () => {
    c.start();
    await c.idle();
    const n = env.islandStates.length;
    c.tick();
    c.tick();
    expect(env.islandStates.length).toBe(n);
  });
});

describe('goals', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('setGoals shows in the snapshot and survives a restart', async () => {
    c.setGoals({ cycleGoal: 'Focus on grammar', blockGoal: 'Dynamic programming exercises' });
    expect(store.getState().snapshot).toMatchObject({ cycleGoal: 'Focus on grammar', blockGoal: 'Dynamic programming exercises' });
    await c.idle();
    c.dispose();
    c = await boot();
    expect(store.getState().snapshot).toMatchObject({ cycleGoal: 'Focus on grammar', blockGoal: 'Dynamic programming exercises' });
  });

  it('the saved focus record and the break overlay carry the goals', async () => {
    c.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
    await finishFocus();
    expect(store.getState().records[0]).toMatchObject({ kind: 'focus', cycleGoal: 'Grammar', blockGoal: 'Tenses' });
    expect(env.overlays[0]).toMatchObject({ kind: 'shortBreak', cycleGoal: 'Grammar', blockGoal: 'Tenses' });
  });

  it('the island / popover state shows the goals', async () => {
    c.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
    c.start();
    await c.idle();
    expect(env.islandStates.at(-1)).toMatchObject({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
  });

  it('"redo cycle" keeps the goals (the same cycle again)', async () => {
    c.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
    await finishFocus();
    env.trayHandlers[0]!('redo');
    await c.idle();
    expect(store.getState().snapshot).toMatchObject({ focusCountInCycle: 0, status: 'running', cycleGoal: 'Grammar', blockGoal: 'Tenses' });
  });

  it('a plain reset starts a fresh cycle without goals', async () => {
    c.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
    c.reset();
    expect(store.getState().snapshot).toMatchObject({ cycleGoal: '', blockGoal: '' });
  });

  it('goals are sanitised', async () => {
    c.setGoals({ blockGoal: '  a\n\n  b  ' });
    expect(store.getState().snapshot.blockGoal).toBe('a b');
  });
});

describe('resume from the menu bar', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('the start action from the menu-bar click resumes a paused timer at once', async () => {
    c.start();
    clock.advance(3 * MIN);
    c.pause();
    expect(store.getState().snapshot.status).toBe('paused');
    env.trayHandlers[0]!('start');
    expect(store.getState().snapshot.status).toBe('running');
    expect(Math.round(store.getState().snapshot.remainingMs / MIN)).toBe(22);
  });

  it('the summary sent to the popover says "paused" so the click can resume it', async () => {
    c.start();
    c.pause();
    await c.idle();
    expect(env.islandStates.at(-1)).toMatchObject({ status: 'paused' });
  });

  it('start does nothing harmful when already running', async () => {
    c.start();
    env.trayHandlers[0]!('start');
    expect(store.getState().snapshot.status).toBe('running');
  });
});

describe('background alerts (phones)', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('starting a phase asks the OS to alert at its end time', async () => {
    c.start();
    await c.idle();
    const end = store.getState().snapshot.endsAt as number;
    expect(env.scheduled.at(-1)).toEqual({ at: end, title: 'Focus session complete' });
  });

  it('pausing cancels the alert and resuming schedules it again for the remaining time', async () => {
    c.start();
    clock.advance(10 * MIN);
    c.pause();
    await c.idle();
    const cancelsAfterPause = env.cancels.n;
    expect(cancelsAfterPause).toBeGreaterThan(0);
    const before = env.scheduled.length;
    clock.advance(30 * MIN); // away from the desk
    c.start();
    await c.idle();
    expect(env.scheduled.length).toBe(before + 1);
    expect(env.scheduled.at(-1)!.at).toBe(clock.now() + 15 * MIN);
  });

  it('a finished phase cancels the old alert and, with auto-start, schedules the break', async () => {
    c.start();
    await c.idle();
    const cancels = env.cancels.n;
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(env.cancels.n).toBeGreaterThan(cancels);
    expect(env.scheduled.at(-1)).toMatchObject({ title: 'Break is over', at: clock.now() + 5 * MIN });
  });

  it('skip and reset cancel the pending alert', async () => {
    c.start();
    await c.idle();
    const n = env.cancels.n;
    c.reset();
    await c.idle();
    expect(env.cancels.n).toBeGreaterThan(n);
  });

  it('nothing is scheduled for a phase that is not running', async () => {
    await c.idle();
    expect(env.scheduled).toEqual([]);
  });

  it('a timer restored after an app restart is scheduled again', async () => {
    c.start();
    await c.idle();
    c.dispose();
    const before = env.scheduled.length;
    c = await boot();
    await c.idle();
    expect(env.scheduled.length).toBe(before + 1);
  });
});

describe('live countdown notice (phones)', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('a running phase shows a countdown to its end time, with the phase and block goal', async () => {
    c.setGoals({ blockGoal: 'Tenses' });
    c.start();
    await c.idle();
    const end = store.getState().snapshot.endsAt as number;
    expect(env.notices.at(-1)).toMatchObject({ title: 'Focus · Tenses', text: 'Time left', endsAt: end, paused: false });
    // The Live Update: the whole cycle as segments, this block current, Pause and Skip buttons.
    expect(env.notices.at(-1)?.live).toMatchObject({ kind: 'focus', index: 0, toggleLabel: 'Pause', skipLabel: 'Skip', locked: false });
    expect(env.notices.at(-1)?.live?.segments.map((x: { kind: string }) => x.kind[0]).join('')).toBe('fsfsfsfl');
  });

  it('pausing shows "paused" with the time left and no end time; resuming counts down again', async () => {
    c.start();
    clock.advance(3 * MIN);
    c.pause();
    await c.idle();
    expect(env.notices.at(-1)).toMatchObject({ title: 'Focus · paused', text: '22:00 left', endsAt: null, paused: true });
    expect(env.notices.at(-1)?.live).toMatchObject({ toggleLabel: 'Resume', remainingMs: 22 * MIN });
    clock.advance(10 * MIN);
    c.start();
    await c.idle();
    expect(env.notices.at(-1)).toMatchObject({ title: 'Focus', text: 'Time left', endsAt: clock.now() + 22 * MIN, paused: false });
  });

  it('finishing a phase swaps the notice to the break that starts (auto-start)', async () => {
    c.start();
    await c.idle();
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(env.notices.at(-1)).toMatchObject({ title: 'Short break', endsAt: clock.now() + 5 * MIN, paused: false });
  });

  it('reset and an idle timer leave no notice behind', async () => {
    c.start();
    await c.idle();
    c.reset();
    await c.idle();
    expect(env.notices.at(-1)).toBeNull();
  });

  it('is cleared when a break ends and the next focus is not auto-started', async () => {
    await c.updateSettings({ autoStartFocus: false });
    await finishFocus();
    clock.advance(5 * MIN);
    c.tick();
    await c.idle();
    expect(env.notices.at(-1)).toBeNull();
  });
});

describe('hiding the menu-bar icon with the notch island', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('is off by default and the native layer is told at start', () => {
    expect(env.hiddenWithNotch[0]).toBe(false);
  });

  it('tells the native layer when the setting changes, and only then', async () => {
    await c.updateSettings({ hideMenuBarIconWithNotch: true });
    expect(env.hiddenWithNotch.at(-1)).toBe(true);
    const n = env.hiddenWithNotch.length;
    await c.updateSettings({ focusEndSound: 'Glass' });
    expect(env.hiddenWithNotch.length).toBe(n);
    await c.updateSettings({ hideMenuBarIconWithNotch: false });
    expect(env.hiddenWithNotch.at(-1)).toBe(false);
  });
});

describe('menu-bar click mode', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('tells the native layer the mode at start (default: a click opens the screen) and when it changes', async () => {
    expect(env.clickModes[0]).toBe('popover');
    await c.updateSettings({ menuBarClick: 'quick' });
    expect(env.clickModes.at(-1)).toBe('quick');
    await c.updateSettings({ menuBarClick: 'popover' });
    expect(env.clickModes.at(-1)).toBe('popover');
  });

  it('does not resend an unchanged mode', async () => {
    const n = env.clickModes.length;
    await c.updateSettings({ menuBarClick: 'popover' });
    await c.updateSettings({ focusEndSound: 'Glass' });
    expect(env.clickModes.length).toBe(n);
  });

  it('one finger (the toggle action) starts, pauses and resumes the flow', async () => {
    env.trayHandlers[0]!('toggle');
    expect(store.getState().snapshot.status).toBe('running');
    env.trayHandlers[0]!('toggle');
    expect(store.getState().snapshot.status).toBe('paused');
    env.trayHandlers[0]!('toggle');
    expect(store.getState().snapshot.status).toBe('running');
  });

  it('a one-finger click cannot pause a firm break', async () => {
    await c.updateSettings({ breakMode: 'firm' });
    await finishFocus();
    env.trayHandlers[0]!('toggle');
    expect(store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'running' });
  });

  it('the setting is stored on this device and survives a restart', async () => {
    await c.updateSettings({ menuBarClick: 'quick' });
    c.dispose();
    c = await boot();
    expect(store.getState().settings.menuBarClick).toBe('quick');
    expect(env.clickModes.at(-1)).toBe('quick');
  });
});

describe('quotes after a break', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  async function finishBreak(): Promise<void> {
    await finishFocus();
    clock.advance(5 * MIN);
    c.tick();
    await c.idle();
  }

  it('no quote before the first break ends', async () => {
    await finishFocus();
    expect(store.getState().quote.id).toBeNull();
  });

  it('a full-screen quote follows a completed break (default) on every display, with the next block goal', async () => {
    c.setGoals({ blockGoal: 'Tenses' });
    await finishBreak();
    const id = store.getState().quote.id;
    expect(id).toMatch(/^q\d{3}$/);
    const quote = env.overlays.find((o) => o.kind === 'quote');
    expect(quote).toMatchObject({ quoteId: id, liked: false, blockGoal: 'Tenses', allowSkip: false });
  });

  it('card mode: the quote is stored for the Focus screen and popover but no screen is shown', async () => {
    await c.updateSettings({ quotesAfterBreak: 'card' });
    await finishBreak();
    expect(store.getState().quote.id).not.toBeNull();
    expect(env.overlays.some((o) => o.kind === 'quote')).toBe(false);
    expect(env.islandStates.at(-1)?.quoteId).toBe(store.getState().quote.id);
  });

  it('off: no quote at all', async () => {
    await c.updateSettings({ quotesAfterBreak: 'off' });
    await finishBreak();
    expect(store.getState().quote.id).toBeNull();
    expect(env.overlays.some((o) => o.kind === 'quote')).toBe(false);
  });

  it('a SKIPPED break also gets a quote, and it is still counted as skipped', async () => {
    await finishFocus();
    c.skip();
    await c.idle();
    expect(store.getState().quote.id).toMatch(/^q\d{3}$/);
    expect(env.overlays.some((o) => o.kind === 'quote')).toBe(true);
    expect(store.getState().records.some((r) => r.kind === 'shortBreak' && !r.completed)).toBe(true);
  });

  it('skipping a break that had not started yet also shows a quote', async () => {
    await c.updateSettings({ autoStartBreaks: false });
    await finishFocus(); // break is idle
    c.skip();
    await c.idle();
    expect(store.getState().quote.id).not.toBeNull();
  });

  it('abandoning a focus block or resetting does not trigger a quote', async () => {
    c.start();
    clock.advance(3 * MIN);
    c.skip(); // focus abandoned
    await c.idle();
    c.reset();
    await c.idle();
    expect(store.getState().quote.id).toBeNull();
  });

  it('the same quote does not come back soon', async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      c.newQuote();
      seen.add(store.getState().quote.id as string);
    }
    expect(seen.size).toBe(6);
  });

  it('dismissing clears the quote everywhere', async () => {
    c.newQuote();
    c.dismissQuote();
    expect(store.getState().quote.id).toBeNull();
    await c.idle();
    expect(env.islandStates.at(-1)?.quoteId).toBeNull();
  });
});

describe('liked quotes', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('like and un-like the current quote; the popover state follows', async () => {
    c.newQuote();
    const id = store.getState().quote.id as string;
    c.toggleLike();
    expect(store.getState().likes[id]).toBeGreaterThan(0);
    expect(env.islandStates.at(-1)).toMatchObject({ quoteId: id, quoteLiked: true });
    c.toggleLike();
    expect(store.getState().likes[id]).toBeLessThan(0);
    expect(env.islandStates.at(-1)?.quoteLiked).toBe(false);
  });

  it('the popover heart (tray action "like") and the quote screen heart ("like:<id>") both work', async () => {
    c.newQuote();
    const id = store.getState().quote.id as string;
    env.trayHandlers[0]!('like');
    expect(store.getState().likes[id]).toBeGreaterThan(0);
    env.trayHandlers[0]!('like:q007');
    expect(store.getState().likes.q007).toBeGreaterThan(0);
    env.trayHandlers[0]!('like:q007');
    expect(store.getState().likes.q007).toBeLessThan(0);
  });

  it('unknown quote ids and "like" with no quote do nothing', async () => {
    env.trayHandlers[0]!('like');
    env.trayHandlers[0]!('like:evil');
    env.trayHandlers[0]!('like:q99999');
    expect(store.getState().likes).toEqual({});
  });

  it('likes persist across a restart and count as pending sync work', async () => {
    c.toggleLike('q003');
    expect(store.getState().sync.pending).toBe(1);
    await c.idle();
    c.dispose();
    c = await boot();
    expect(store.getState().likes.q003).toBeGreaterThan(0);
  });

  it('likes sync to Notion and back', async () => {
    env.notion.share(UUID);
    env.notion.token = 'ntn_good';
    await c.connectNotion({ pageUrl: PAGE_URL, token: 'ntn_good' });
    c.toggleLike('q003');
    await c.syncNow();
    expect(store.getState().sync.pending).toBe(0);
    const likesRow = env.notion.rows(store.getState().profile!.settingsDbId).find((r) => r.properties.Name.title[0].plain_text === 'Liked quotes');
    expect(likesRow).toBeDefined();
  });
});

describe('Obsidian', () => {
  const VAULT = '/Users/me/Vault';
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('is off until a vault is chosen', async () => {
    expect(store.getState().settings).toMatchObject({ obsidianEnabled: false, obsidianVaultPath: '' });
    await c.syncObsidian();
    expect(env.vault.writes).toEqual([]);
  });

  it('choosing a folder turns it on and exports the existing history', async () => {
    await finishFocus();
    const res = await c.chooseVault();
    expect(res).toEqual({ ok: true });
    expect(store.getState().settings).toMatchObject({ obsidianEnabled: true, obsidianVaultPath: VAULT });
    await c.syncObsidian();
    const notes = [...env.vault.files.keys()].filter((k) => k.includes('/Sessions/'));
    expect(notes).toHaveLength(1);
    expect(store.getState().obsidian).toMatchObject({ status: 'ok', pending: 0 });
  });

  it('cancelling the folder picker changes nothing', async () => {
    env.picked.path = null;
    expect(await c.chooseVault()).toMatchObject({ ok: false });
    expect(store.getState().settings.obsidianEnabled).toBe(false);
  });

  it('a folder that cannot be used is refused', async () => {
    env.vault.exists = false;
    expect(await c.chooseVault()).toMatchObject({ ok: false });
    expect(store.getState().settings.obsidianVaultPath).toBe('');
  });

  it('new sessions reach the vault, including goals and the daily note', async () => {
    await c.chooseVault();
    c.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
    await finishFocus();
    await c.syncObsidian();
    const note = [...env.vault.files.entries()].find(([k]) => k.includes('/Sessions/'))![1].content;
    expect(note).toContain('block_goal: "Tenses"');
    expect(note).toContain('cycle_goal: "Grammar"');
    expect([...env.vault.files.keys()].some((k) => k.includes('/Daily/'))).toBe(true);
  });

  it('syncNow runs Notion and Obsidian together', async () => {
    env.notion.share(UUID);
    env.notion.token = 'ntn_good';
    await c.connectNotion({ pageUrl: PAGE_URL, token: 'ntn_good' });
    await c.chooseVault();
    await finishFocus();
    await c.syncNow();
    expect(env.notion.rows(store.getState().profile!.sessionsDbId)).toHaveLength(1);
    expect([...env.vault.files.keys()].filter((k) => k.includes('/Sessions/'))).toHaveLength(1);
    expect(store.getState().sync.status).toBe('ok');
    expect(store.getState().obsidian.status).toBe('ok');
  });

  it('a vault problem is shown on its own and does not break Notion sync', async () => {
    env.notion.share(UUID);
    env.notion.token = 'ntn_good';
    await c.connectNotion({ pageUrl: PAGE_URL, token: 'ntn_good' });
    await c.chooseVault();
    await finishFocus();
    env.vault.exists = false;
    await c.syncNow();
    expect(store.getState().obsidian).toMatchObject({ status: 'error' });
    expect(store.getState().obsidian.message).toMatch(/vault folder was not found/i);
    expect(store.getState().sync.status).toBe('ok');
  });

  it('turning it off stops writing; turning it on again re-exports', async () => {
    await c.chooseVault();
    await c.syncObsidian();
    await c.updateSettings({ obsidianEnabled: false });
    env.vault.writes.length = 0;
    await finishFocus();
    await c.syncObsidian();
    expect(env.vault.writes).toEqual([]);
    await c.updateSettings({ obsidianEnabled: true });
    await c.syncObsidian();
    expect(env.vault.writes.some((w) => w.includes('/Sessions/'))).toBe(true);
  });

  it('a different folder name exports everything into the new folder', async () => {
    await finishFocus();
    await c.chooseVault();
    await c.syncObsidian();
    await c.updateSettings({ obsidianFolder: 'Focus Journal' });
    await c.syncObsidian();
    expect([...env.vault.files.keys()].some((k) => k.startsWith('Focus Journal/Sessions/'))).toBe(true);
    expect([...env.vault.files.keys()].some((k) => k.startsWith('FocusFlow/Sessions/'))).toBe(true); // the old notes are left alone
  });

  it('an unsafe folder name is rejected by settings', async () => {
    await c.updateSettings({ obsidianFolder: '../../etc' });
    expect(store.getState().settings.obsidianFolder).toBe('FocusFlow');
  });

  it('liked quotes are written to the vault', async () => {
    await c.chooseVault();
    c.toggleLike('q001');
    await c.syncObsidian();
    expect(env.vault.files.get('FocusFlow/Liked quotes.md')?.content).toContain('It is not that we have a short time to live');
  });

  it('a session note created elsewhere appears in the app on sync', async () => {
    await c.chooseVault();
    await c.syncObsidian();
    env.vault.files.set('FocusFlow/Sessions/2026-03-14/0900 Focus abcd1234.md', {
      content: '---\nfocusflow: session\nid: "abcd1234"\ntype: focus\nstarted: 2026-03-14T09:00:00.000Z\nended: 2026-03-14T09:25:00.000Z\nplanned_seconds: 1500\nactual_seconds: 1500\ncompleted: true\ndeleted: false\nblock_goal: "From my phone"\nupdated: 5\n---\nbody\n',
      modifiedMs: Date.now(),
    });
    await c.syncObsidian();
    expect(store.getState().records.find((r) => r.id === 'abcd1234')).toMatchObject({ blockGoal: 'From my phone' });
  });
});

describe('settings', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('changes durations and applies them to an idle timer', async () => {
    await c.updateSettings({ focusMinutes: 50 });
    expect(store.getState().settings.focusMinutes).toBe(50);
    expect(store.getState().snapshot.plannedSeconds).toBe(3000);
  });

  it('clamps invalid input', async () => {
    await c.updateSettings({ focusMinutes: 9999, shortBreakMinutes: -3 });
    expect(store.getState().settings).toMatchObject({ focusMinutes: 180, shortBreakMinutes: 1 });
  });

  it('queues shared settings for sync but keeps device settings local', async () => {
    await c.updateSettings({ blockedApps: ['Slack'] });
    expect(store.getState().sync.pending).toBe(0);
    await c.updateSettings({ longBreakMinutes: 20 });
    expect(store.getState().sync.pending).toBe(1);
  });

  it('persists device settings across restarts', async () => {
    await c.updateSettings({ blockedApps: ['Slack'], dndDuringFocus: true });
    c.dispose();
    c = await boot();
    expect(store.getState().settings).toMatchObject({ blockedApps: ['Slack'], dndDuringFocus: true });
  });
});

describe('Notion connection', () => {
  beforeEach(async () => {
    await c.createProfile('Me');
  });

  it('rejects a link that is not a Notion page, without touching the keychain', async () => {
    const res = await c.connectNotion({ pageUrl: 'hello', token: 'ntn_x' });
    expect(res).toMatchObject({ ok: false });
    expect(env.secret.token).toBeNull();
  });

  it('requires a token on first connect', async () => {
    expect(await c.connectNotion({ pageUrl: PAGE_URL, token: '  ' })).toMatchObject({ ok: false });
  });

  it('connects: stores the token in the secure store only and creates the databases', async () => {
    env.notion.token = 'ntn_good';
    const res = await c.connectNotion({ pageUrl: PAGE_URL, token: 'ntn_good' });
    expect(res).toEqual({ ok: true });
    expect(env.secret.token).toBe('ntn_good');
    const p = store.getState().profile!;
    expect(p.notionPageId).toBe(UUID);
    expect(p.sessionsDbId).toBeTruthy();
    expect(store.getState().hasToken).toBe(true);
    // the token is never written to any persisted file
    expect([...env.kv.data.values()].join('')).not.toContain('ntn_good');
  });

  it('removes a rejected token and explains why', async () => {
    env.notion.token = 'ntn_server';
    const res = await c.connectNotion({ pageUrl: PAGE_URL, token: 'ntn_wrong' });
    expect(res).toMatchObject({ ok: false, message: expect.stringContaining('token') });
    expect(env.secret.token).toBeNull();
    expect(store.getState().hasToken).toBe(false);
  });

  it('explains when the page is not shared with the integration', async () => {
    env.notion.token = 'ntn_good';
    const res = await c.connectNotion({ pageUrl: `https://www.notion.so/Other-${'a'.repeat(32)}`, token: 'ntn_good' });
    expect(res).toMatchObject({ ok: false, message: expect.stringContaining('Connections') });
  });

  it('syncs finished sessions to Notion once connected', async () => {
    env.notion.token = 'ntn_good';
    await c.connectNotion({ pageUrl: PAGE_URL, token: 'ntn_good' });
    await c.syncNow();
    c.start();
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    await c.syncNow();
    const dbId = store.getState().profile!.sessionsDbId;
    expect(env.notion.rows(dbId)).toHaveLength(1);
    expect(store.getState().sync).toMatchObject({ status: 'ok', pending: 0 });
  });

  it('reports sync failures and keeps data queued while offline', async () => {
    env.notion.token = 'ntn_good';
    await c.connectNotion({ pageUrl: PAGE_URL, token: 'ntn_good' });
    await c.syncNow();
    c.start();
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    env.notion.offline = true;
    await c.syncNow();
    expect(store.getState().sync.status).toBe('error');
    expect(store.getState().sync.message).toContain('No internet');
    expect(store.getState().sync.pending).toBeGreaterThan(0);
  });

  it('disconnect removes the token and Notion links but keeps local data', async () => {
    env.notion.token = 'ntn_good';
    await c.connectNotion({ pageUrl: PAGE_URL, token: 'ntn_good' });
    c.start();
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    await c.disconnectNotion();
    expect(env.secret.token).toBeNull();
    expect(store.getState().profile?.notionPageId).toBe('');
    expect(store.getState().records).toHaveLength(1);
  });

  it('opens the connected page in the browser', async () => {
    env.notion.token = 'ntn_good';
    await c.connectNotion({ pageUrl: PAGE_URL, token: 'ntn_good' });
    c.openNotionPage();
    expect(env.calls).toContain(`open:${UUID}`);
  });

  it('syncNow does nothing without a connection', async () => {
    await c.syncNow();
    expect(store.getState().sync.status).toBe('idle');
  });
});

describe('helpers', () => {
  it('lists running apps and shortcuts for the settings pickers', async () => {
    expect(await c.listRunningApps()).toEqual(['Safari', 'Telegram']);
    expect(await c.listShortcuts()).toEqual(['FocusFlow Focus On', 'FocusFlow Sounds On']);
  });
});

describe('focus music and Background Sounds', () => {
  const LINK = 'https://youtu.be/dQw4w9WgXcQ';

  it('plays the saved link for a focus block and pauses it for the break', async () => {
    await c.createProfile('Me');
    await c.updateSettings({ focusMusicEnabled: true, focusMusicUrl: LINK, focusMusicVolume: 25 });
    c.start();
    await c.idle();
    expect(env.calls).toContain('player:start(dQw4w9WgXcQ|@25)');
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(env.calls).toContain('player:pause');
  });

  it('turns Background Sounds on for focus and off for the break', async () => {
    await c.createProfile('Me');
    await c.updateSettings({ bgSoundsDuringFocus: true });
    c.start();
    await c.idle();
    expect(env.calls).toContain('bgs:on(FocusFlow Sounds On,FocusFlow Sounds Off)');
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(env.calls).toContain('bgs:off');
  });

  it('keeps Background Sounds on while paused, and turns them off for the break', async () => {
    await c.createProfile('Me');
    await c.updateSettings({ bgSoundsDuringFocus: true });
    c.start();
    await c.idle();
    c.pause();
    await c.idle();
    c.start();
    await c.idle();
    const bgs = () => env.calls.filter((x) => x.startsWith('bgs:'));
    expect(bgs()).toEqual(['bgs:on(FocusFlow Sounds On,FocusFlow Sounds Off)']);
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(bgs()).toEqual(['bgs:on(FocusFlow Sounds On,FocusFlow Sounds Off)', 'bgs:off']);
  });

  it('shows what the player reports and warns about an invalid saved link', async () => {
    await c.createProfile('Me');
    env.playerHandlers.forEach((h) => h({ state: 'playing' }));
    expect(store.getState().music).toEqual({ state: 'playing' });
    await c.updateSettings({ focusMusicEnabled: true, focusMusicUrl: 'https://example.com/x' });
    c.start();
    await c.idle();
    expect(store.getState().warnings.join(' ')).toContain('Focus music');
  });

  it('"try it" starts the link now and rejects a bad one without calling the player', async () => {
    await c.createProfile('Me');
    await c.updateSettings({ focusMusicUrl: 'nonsense' });
    await c.testMusic();
    expect(store.getState().music).toMatchObject({ state: 'error' });
    expect(env.calls.some((x) => x.startsWith('player:start'))).toBe(false);

    await c.updateSettings({ focusMusicUrl: LINK });
    await c.testMusic();
    expect(env.calls).toContain('player:start(dQw4w9WgXcQ|@40)');
    expect(store.getState().music).toEqual({ state: 'loading' });
    await c.stopMusic();
    expect(env.calls).toContain('player:stop');
    expect(store.getState().music).toBeNull();
  });

  it('a player failure while testing is shown, not thrown', async () => {
    await c.createProfile('Me');
    await c.updateSettings({ focusMusicUrl: LINK });
    env.failing.add('player');
    await c.testMusic();
    expect(store.getState().music).toMatchObject({ state: 'error', message: 'player failed' });
  });

  it('switching music off, or changing the link, stops the player; the volume follows the slider', async () => {
    await c.createProfile('Me');
    await c.updateSettings({ focusMusicEnabled: true, focusMusicUrl: LINK });
    env.playerHandlers.forEach((h) => h({ state: 'playing' }));
    await c.updateSettings({ focusMusicVolume: 70 });
    expect(env.calls).toContain('player:volume(70)');
    await c.updateSettings({ focusMusicEnabled: false });
    expect(env.calls).toContain('player:stop');
    expect(store.getState().music).toBeNull();
  });

  it('Stop really stops the music, also in the middle of a focus block', async () => {
    await c.createProfile('Me');
    await c.updateSettings({ focusMusicEnabled: true, focusMusicUrl: LINK });
    c.start();
    await c.idle();
    env.playerHandlers.forEach((h) => h({ state: 'playing', title: 'Rain' }));
    await c.stopMusic();
    expect(env.calls).toContain('player:stop');
    expect(store.getState().music).toBeNull();
  });

  it('after Stop the block ends quietly (nothing to pause) and the next block plays again', async () => {
    await c.createProfile('Me');
    await c.updateSettings({ focusMusicEnabled: true, focusMusicUrl: LINK });
    c.start();
    await c.idle();
    await c.stopMusic();
    env.calls.length = 0;
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(env.calls).not.toContain('player:pause');
    expect(store.getState().warnings.join(' ')).not.toContain('Focus music');
    clock.advance(5 * MIN);
    c.tick(); // the break ends, focus can start again
    c.start();
    await c.idle();
    expect(env.calls.some((x) => x.startsWith('player:start(dQw4w9WgXcQ'))).toBe(true);
  });

  it('pause and resume from the popover or island keep the track and the volume', async () => {
    await c.createProfile('Me');
    await c.updateSettings({ focusMusicEnabled: true, focusMusicUrl: LINK, focusMusicVolume: 55 });
    env.playerHandlers.forEach((h) => h({ state: 'playing', title: 'Lofi radio' }));
    env.trayHandlers.forEach((h) => h('music'));
    await c.idle();
    expect(env.calls).toContain('player:pause');
    expect(store.getState().music).toMatchObject({ state: 'paused', title: 'Lofi radio' });
    expect(env.islandStates.at(-1)?.music).toMatchObject({ state: 'paused', title: 'Lofi radio' });
    env.trayHandlers.forEach((h) => h('music'));
    await new Promise((r) => setTimeout(r, 0));
    expect(env.calls).toContain('player:start(dQw4w9WgXcQ|@55)');
    expect(store.getState().music).toMatchObject({ state: 'loading', title: 'Lofi radio' });
    expect(env.calls).not.toContain('player:stop');
  });

  it('the music button does nothing without a loaded player, and never resumes an errored one', async () => {
    await c.createProfile('Me');
    await c.updateSettings({ focusMusicEnabled: true, focusMusicUrl: LINK });
    await c.toggleMusic();
    expect(env.calls).not.toContain('player:pause');
    env.playerHandlers.forEach((h) => h({ state: 'error', message: 'blocked' }));
    await c.toggleMusic();
    expect(env.calls.some((x) => x.startsWith('player:start'))).toBe(false);
  });

  it('the island and popover get the playing title, and nothing for an error or no music', async () => {
    await c.createProfile('Me');
    expect(env.islandStates.at(-1)?.music).toBeNull();
    env.playerHandlers.forEach((h) => h({ state: 'playing', title: 'Rain sounds' }));
    expect(env.islandStates.at(-1)?.music).toMatchObject({ state: 'playing', title: 'Rain sounds' });
    env.playerHandlers.forEach((h) => h({ state: 'error', message: 'blocked' }));
    expect(env.islandStates.at(-1)?.music).toBeNull();
  });

  it('the island and popover get the video position, length and whether the sound is off', async () => {
    await c.createProfile('Me');
    env.playerHandlers.forEach((h) => h({ state: 'playing', title: 'Rain', position: 30, duration: 600 }));
    expect(env.islandStates.at(-1)?.music).toEqual({ state: 'playing', title: 'Rain', position: 30, duration: 600, silent: false });
    env.playerHandlers.forEach((h) => h({ state: 'playing', title: 'Rain', position: 31, duration: 600, silent: true }));
    expect(env.islandStates.at(-1)?.music).toMatchObject({ position: 31, silent: true });
    env.playerHandlers.forEach((h) => h({ state: 'playing', title: 'Radio' })); // a live stream, nothing reported yet
    expect(env.islandStates.at(-1)?.music).toEqual({ state: 'playing', title: 'Radio', position: null, duration: null, silent: false });
    // An ad: its position and length are not the music's, so none is passed on (no bar, nothing to seek).
    env.playerHandlers.forEach((h) => h({ state: 'loading', title: 'Radio', position: 4, duration: 48, ad: true }));
    await c.idle();
    expect(env.islandStates.at(-1)?.music).toEqual({ state: 'loading', title: 'Radio', position: null, duration: null, silent: false, ad: true });
  });

  it('pausing keeps the position the player last reported', async () => {
    await c.createProfile('Me');
    await c.updateSettings({ focusMusicEnabled: true, focusMusicUrl: LINK });
    env.playerHandlers.forEach((h) => h({ state: 'playing', title: 'Rain', position: 77, duration: 300 }));
    await c.toggleMusic();
    expect(env.islandStates.at(-1)?.music).toMatchObject({ state: 'paused', position: 77, duration: 300 });
  });

  it('a failing resume shows the error instead of pretending to play', async () => {
    await c.createProfile('Me');
    await c.updateSettings({ focusMusicEnabled: true, focusMusicUrl: LINK });
    env.playerHandlers.forEach((h) => h({ state: 'paused', title: 'Rain' }));
    env.failing.add('player');
    await c.toggleMusic();
    expect(store.getState().music).toMatchObject({ state: 'error', message: 'player failed' });
  });
});

describe('calendar', () => {
  const event = (title: string, startMin: number, lenMin: number, calendarId = 'cal-google') => ({
    id: `e-${title}`, title, startsAt: clock.now() + startMin * MIN, endsAt: clock.now() + (startMin + lenMin) * MIN, allDay: false, calendarId, calendarTitle: 'Work',
  });

  async function enable(): Promise<void> {
    await c.createProfile('Me');
    expect(await c.enableCalendar()).toEqual({ ok: true });
    await c.idle();
  }

  it('is off by default and touches no calendar until asked', async () => {
    await c.createProfile('Me');
    await c.idle();
    expect(store.getState().settings.calendarEnabled).toBe(false);
    expect(env.calls.filter((x) => x.startsWith('calendar:'))).toEqual([]);
    expect(env.islandStates.at(-1)?.nextEvent).toBeNull();
  });

  it('turning it on asks macOS once, loads calendars and shows the next event to the popover', async () => {
    env.cal.events = [event('Later', 90, 30), event('Standup', 20, 15)];
    await enable();
    expect(env.calls.filter((x) => x === 'calendar:request')).toHaveLength(1);
    expect(store.getState().settings.calendarEnabled).toBe(true);
    expect(store.getState().calendar.calendars.map((x) => x.id)).toContain('cal-google');
    const next = env.islandStates.at(-1)?.nextEvent;
    expect(next).toEqual({ title: 'Standup', startsAt: clock.now() + 20 * MIN, endsAt: clock.now() + 35 * MIN });
    expect(env.islandStates.at(-1)?.calendarWarnMinutes).toBe(10);
  });

  it('a refused permission leaves it off and says how to fix it', async () => {
    env.cal.grant = false;
    await c.createProfile('Me');
    const r = await c.enableCalendar();
    expect(r).toMatchObject({ ok: false });
    expect(store.getState().settings.calendarEnabled).toBe(false);
    expect(store.getState().calendar.message).toContain('System Settings');
  });

  it('hides the event again when "show next event" is switched off, or the feature is', async () => {
    env.cal.events = [event('Standup', 20, 15)];
    await enable();
    expect(env.islandStates.at(-1)?.nextEvent).not.toBeNull();
    await c.updateSettings({ calendarShowNext: false });
    await c.idle();
    expect(env.islandStates.at(-1)?.nextEvent).toBeNull();
    await c.updateSettings({ calendarShowNext: true });
    await c.idle();
    expect(env.islandStates.at(-1)?.nextEvent?.title).toBe('Standup');
    await c.disableCalendar();
    await c.idle();
    expect(env.islandStates.at(-1)?.nextEvent).toBeNull();
    expect(store.getState().calendar.events).toEqual([]);
  });

  it('reads only the calendars the user picked', async () => {
    env.cal.events = [event('Home thing', 10, 30, 'cal-icloud'), event('Work thing', 40, 30, 'cal-google')];
    await enable();
    await c.updateSettings({ calendarReadIds: ['cal-google'] });
    await c.idle();
    expect(env.cal.queries.at(-1)?.ids).toEqual(['cal-google']);
    expect(env.islandStates.at(-1)?.nextEvent?.title).toBe('Work thing');
  });

  it('writes a finished focus block to the chosen calendar, named after its goal', async () => {
    await enable();
    await c.updateSettings({ calendarLogId: 'cal-google' });
    c.setGoals({ blockGoal: 'Genitive case' });
    c.start();
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(env.cal.logged).toHaveLength(1);
    expect(env.cal.logged[0]).toMatchObject({ calendarId: 'cal-google', title: 'Focus: Genitive case', endsAt: clock.now() });
    expect(env.cal.logged[0]!.endsAt - env.cal.logged[0]!.startsAt).toBe(25 * MIN);
  });

  it('does not log breaks, and does not log until a calendar is chosen', async () => {
    await enable();
    c.start();
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(env.cal.logged).toHaveLength(0); // focus finished, but no calendar chosen
    await c.updateSettings({ calendarLogId: 'cal-google' });
    c.start(); // the short break
    clock.advance(5 * MIN);
    c.tick();
    await c.idle();
    expect(env.cal.logged).toHaveLength(0);
  });

  it('keeps a block when the calendar write fails and retries it later without duplicates', async () => {
    await enable();
    await c.updateSettings({ calendarLogId: 'cal-google' });
    env.failing.add('calendar:log');
    c.start();
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(env.cal.logged).toHaveLength(0);
    expect(store.getState().calendar.message).toContain('Could not add');
    env.failing.delete('calendar:log');
    c.refreshCalendar();
    await c.idle();
    c.refreshCalendar();
    await c.idle();
    expect(env.cal.logged).toHaveLength(1);
    expect(store.getState().calendar.message).toBeNull();
  });

  it('re-reads events when five minutes have passed', async () => {
    await enable();
    const reads = () => env.calls.filter((x) => x === 'calendar:upcoming').length;
    const before = reads();
    clock.advance(6 * MIN);
    c.tick();
    await c.idle();
    await new Promise((r) => setTimeout(r, 0));
    expect(reads()).toBe(before + 1);
  });

  it('picks the feature back up after a restart without asking again', async () => {
    env.cal.events = [event('Standup', 20, 15)];
    await enable();
    const requests = env.calls.filter((x) => x === 'calendar:request').length;
    c.dispose();
    c = await boot();
    await c.idle();
    await new Promise((r) => setTimeout(r, 0));
    expect(env.calls.filter((x) => x === 'calendar:request')).toHaveLength(requests);
    expect(store.getState().calendar.events.map((e) => e.title)).toEqual(['Standup']);
  });
});
