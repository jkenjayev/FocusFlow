import { describe, expect, it } from 'vitest';
import { DEFAULT_DEVICE } from '../core/settings';
import { FocusEnvironment, REAPPLY_MS, type IntervalApi } from './focusEnvironment';
import { fakePlatform } from './testPlatform';

class FakeInterval implements IntervalApi {
  fns = new Map<number, () => void>();
  id = 0;
  setInterval(fn: () => void) {
    this.fns.set(++this.id, fn);
    return this.id;
  }
  clearInterval(h: unknown) {
    this.fns.delete(h as number);
  }
  fire() {
    for (const f of this.fns.values()) f();
  }
}

const features = (over = {}) => ({ ...DEFAULT_DEVICE, pauseMusicDuringFocus: false, ...over });

describe('FocusEnvironment', () => {
  it('does nothing when every protection is off', async () => {
    const env = fakePlatform();
    const f = new FocusEnvironment(env.platform.focus, new FakeInterval());
    expect(await f.enter(features())).toEqual([]);
    expect(env.calls).toEqual([]);
  });

  it('applies exactly the enabled protections', async () => {
    const env = fakePlatform();
    const f = new FocusEnvironment(env.platform.focus, new FakeInterval());
    await f.enter(features({ dndDuringFocus: true, pauseMusicDuringFocus: true, muteAudioDuringFocus: true, blockedApps: ['Telegram'] }));
    expect(env.calls).toEqual(['dnd:on(FocusFlow Focus On,FocusFlow Focus Off)', 'media:pause', 'audio:silence', 'apps:hide(Telegram)']);
  });

  it('leave restores sound and turns Do Not Disturb off, only if it was turned on', async () => {
    const env = fakePlatform();
    const f = new FocusEnvironment(env.platform.focus, new FakeInterval());
    await f.enter(features({ dndDuringFocus: true, muteAudioDuringFocus: true }));
    env.calls.length = 0;
    await f.leave();
    expect(env.calls).toEqual(['audio:restore', 'dnd:off']);

    const env2 = fakePlatform();
    const f2 = new FocusEnvironment(env2.platform.focus, new FakeInterval());
    await f2.enter(features({ muteAudioDuringFocus: true }));
    await f2.leave();
    expect(env2.calls).not.toContain('dnd:off');
  });

  it('a failing feature becomes a warning and does not block the others', async () => {
    const env = fakePlatform();
    env.failing.add('dnd');
    const f = new FocusEnvironment(env.platform.focus, new FakeInterval());
    const warnings = await f.enter(features({ dndDuringFocus: true, muteAudioDuringFocus: true }));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("Couldn't find shortcut");
    expect(env.calls).toContain('audio:silence');
    // DND never came on, so leaving must not run the off shortcut.
    env.calls.length = 0;
    await f.leave();
    expect(env.calls).not.toContain('dnd:off');
  });

  it('keeps hiding apps the user reopens, and stops after leaving', async () => {
    const env = fakePlatform();
    const timers = new FakeInterval();
    const f = new FocusEnvironment(env.platform.focus, timers);
    await f.enter(features({ blockedApps: ['Slack'], blockedAppsAction: 'quit' }));
    timers.fire();
    expect(env.calls.filter((c) => c === 'apps:quit(Slack)')).toHaveLength(2);
    await f.leave();
    expect(timers.fns.size).toBe(0);
    expect(REAPPLY_MS).toBeGreaterThan(0);
  });

  it('entering twice is a no-op and leaving when inactive does nothing', async () => {
    const env = fakePlatform();
    const f = new FocusEnvironment(env.platform.focus, new FakeInterval());
    expect(await f.leave()).toEqual([]);
    await f.enter(features({ muteAudioDuringFocus: true }));
    await f.enter(features({ muteAudioDuringFocus: true }));
    expect(env.calls.filter((c) => c === 'audio:silence')).toHaveLength(1);
    expect(f.isActive).toBe(true);
  });

  it('reports a failed restore', async () => {
    const env = fakePlatform();
    const f = new FocusEnvironment(env.platform.focus, new FakeInterval());
    await f.enter(features({ muteAudioDuringFocus: true }));
    env.failing.add('audio:restore');
    const w = await f.leave();
    expect(w[0]).toContain('Restore sound');
  });

  describe('focus soundscape', () => {
    const LINK = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    const music = (over = {}) => features({ focusMusicEnabled: true, focusMusicUrl: LINK, focusMusicVolume: 30, ...over });

    it('starts the YouTube link at the chosen volume and pauses it when leaving', async () => {
      const env = fakePlatform();
      const f = new FocusEnvironment(env.platform.focus, new FakeInterval(), env.platform.player);
      expect(await f.enter(music())).toEqual([]);
      await f.leave();
      expect(env.calls).toEqual(['player:start(dQw4w9WgXcQ|@30)', 'audio:restore', 'player:pause']);
    });

    it('turns Background Sounds on with the two shortcuts and off again', async () => {
      const env = fakePlatform();
      const f = new FocusEnvironment(env.platform.focus, new FakeInterval(), env.platform.player);
      await f.enter(features({ bgSoundsDuringFocus: true }));
      await f.leave();
      expect(env.calls).toEqual(['bgs:on(FocusFlow Sounds On,FocusFlow Sounds Off)', 'audio:restore', 'bgs:off']);
    });

    it('keeps Background Sounds on through a pause and does not run the on-shortcut again on resume', async () => {
      const env = fakePlatform();
      const f = new FocusEnvironment(env.platform.focus, new FakeInterval(), env.platform.player);
      await f.enter(features({ bgSoundsDuringFocus: true }));
      await f.leave({ keepBgSounds: true }); // pause
      await f.enter(features({ bgSoundsDuringFocus: true })); // resume
      expect(env.calls.filter((c) => c.startsWith('bgs:'))).toEqual(['bgs:on(FocusFlow Sounds On,FocusFlow Sounds Off)']);
      await f.leave(); // break
      expect(env.calls.filter((c) => c.startsWith('bgs:'))).toEqual(['bgs:on(FocusFlow Sounds On,FocusFlow Sounds Off)', 'bgs:off']);
    });

    it('turns kept Background Sounds off when the paused block ends without resuming', async () => {
      const env = fakePlatform();
      const f = new FocusEnvironment(env.platform.focus, new FakeInterval(), env.platform.player);
      await f.enter(features({ bgSoundsDuringFocus: true }));
      await f.leave({ keepBgSounds: true });
      expect(await f.leave()).toEqual([]);
      expect(env.calls.at(-1)).toBe('bgs:off');
      expect(await f.leave()).toEqual([]); // nothing left to undo
      expect(env.calls.filter((c) => c === 'bgs:off')).toHaveLength(1);
    });

    it('turns kept Background Sounds off on resume if the setting was switched off during the pause', async () => {
      const env = fakePlatform();
      const f = new FocusEnvironment(env.platform.focus, new FakeInterval(), env.platform.player);
      await f.enter(features({ bgSoundsDuringFocus: true }));
      await f.leave({ keepBgSounds: true });
      await f.enter(features({ bgSoundsDuringFocus: false }));
      expect(env.calls.at(-1)).toBe('bgs:off');
    });

    it('lets focus music win over muting the Mac', async () => {
      const env = fakePlatform();
      const f = new FocusEnvironment(env.platform.focus, new FakeInterval(), env.platform.player);
      await f.enter(music({ muteAudioDuringFocus: true }));
      expect(env.calls).not.toContain('audio:silence');
      expect(env.calls.some((c) => c.startsWith('player:start'))).toBe(true);
    });

    it('warns about an invalid link and never starts the player', async () => {
      const env = fakePlatform();
      const f = new FocusEnvironment(env.platform.focus, new FakeInterval(), env.platform.player);
      const w = await f.enter(music({ focusMusicUrl: 'https://evil.example/watch?v=dQw4w9WgXcQ' }));
      expect(w[0]).toContain('Focus music');
      expect(env.calls).toEqual([]);
      expect(await f.leave()).toEqual([]);
      expect(env.calls.filter((c) => c.startsWith('player'))).toEqual([]);
    });

    it('a failing player or shortcut never blocks the other protections', async () => {
      const env = fakePlatform();
      env.failing.add('player');
      env.failing.add('bgs');
      const f = new FocusEnvironment(env.platform.focus, new FakeInterval(), env.platform.player);
      const w = await f.enter(music({ bgSoundsDuringFocus: true, dndDuringFocus: true }));
      expect(w.some((x) => x.startsWith('Background Sounds'))).toBe(true);
      expect(w.some((x) => x.startsWith('Focus music'))).toBe(true);
      expect(env.calls).toContain('dnd:on(FocusFlow Focus On,FocusFlow Focus Off)');
      await f.leave();
      // Neither was switched on, so neither is switched off.
      expect(env.calls).not.toContain('bgs:off');
      expect(env.calls).not.toContain('player:pause');
    });

    it('reports a player that cannot pause', async () => {
      const env = fakePlatform();
      const f = new FocusEnvironment(env.platform.focus, new FakeInterval(), env.platform.player);
      await f.enter(music());
      env.platform.player.pause = async () => {
        throw new Error('gone');
      };
      expect((await f.leave())[0]).toContain('Focus music off');
    });

    it('does nothing for music without a player port (phones)', async () => {
      const env = fakePlatform();
      const f = new FocusEnvironment(env.platform.focus, new FakeInterval());
      expect(await f.enter(music({ muteAudioDuringFocus: true }))).toEqual([]);
      expect(env.calls).toEqual(['audio:silence']);
    });
  });
});
