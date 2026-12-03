import { describe, expect, it, vi } from 'vitest';
import script from '../../src-tauri/src/player_page.js?raw';

/** A stand-in for the hidden YouTube page: a video element, YouTube's own player object, the URL. */
/** The report without its diagnostics suffix (&dg=...), which is only for the player log. */
export const core = (hash: string) => hash.replace(/&d[qg]=.*$/, '');

function page(over: { duration?: number; withPlayer?: boolean; top?: boolean; title?: string; confirm?: { click: () => void } } = {}) {
  const video: Record<string, any> = {
    muted: false, volume: 0.4, paused: false, readyState: 4, seeking: false, ended: false, currentTime: 12.7, duration: over.duration ?? 300,
    pause: vi.fn(() => { video.paused = true; }),
    play: vi.fn(() => { video.paused = false; return Promise.resolve(); }),
    listeners: {} as Record<string, Array<() => void>>,
    addEventListener: (ev: string, fn: () => void) => { (video.listeners[ev] ??= []).push(fn); },
    emit: (ev: string) => (video.listeners[ev] ?? []).forEach((fn: () => void) => fn()),
  };
  const player: Record<string, any> = {
    muted: false,
    isMuted: () => player.muted,
    unMute: vi.fn(() => { player.muted = false; }),
    mute: vi.fn(() => { player.muted = true; }),
    setVolume: vi.fn(),
    seekTo: vi.fn(),
    setPlaybackQualityRange: vi.fn(),
    setPlaybackQuality: vi.fn(),
    getVolume: undefined as undefined | (() => number),
    getPlaybackQuality: undefined as undefined | (() => string),
    getPlaylist: undefined as undefined | (() => string[] | null),
    pauseVideo: vi.fn(() => { video.paused = true; }),
    playVideo: vi.fn(() => { video.paused = false; }),
    ad: false,
    classList: { contains: (c: string) => c === 'ad-showing' && player.ad === true },
  };
  const doc = {
    title: over.title ?? 'Lofi Radio - YouTube',
    hasVideo: true,
    visibilityState: 'visible',
    docListeners: {} as Record<string, Array<() => void>>,
    addEventListener: (ev: string, fn: () => void) => { (doc.docListeners[ev] ??= []).push(fn); },
    querySelector: (sel: string) => (sel === 'video' ? (doc.hasVideo ? video : null) : sel.includes('confirm-button') ? (over.confirm ?? null) : null),
    getElementById: (id: string) => (id === 'movie_player' && over.withPlayer !== false ? player : null),
  };
  const loc = { hash: '', pathname: '/watch', search: '?v=abc', reload: vi.fn() };
  const hist = { state: null, replaceState: (_s: unknown, _t: unknown, url: string) => { loc.hash = url.slice(url.indexOf('#')); } };
  const win: Record<string, any> = {
    listeners: {} as Record<string, Array<() => void>>,
    addEventListener: (ev: string, fn: () => void) => { (win.listeners[ev] ??= []).push(fn); },
  };
  win.top = over.top === false ? {} : win;
  let tick: (() => void) | null = null;
  const timers = { count: 0 };
  new Function('window', 'document', 'location', 'history', 'setInterval', 'encodeURIComponent', script)(
    win, doc, loc, hist, (fn: () => void) => { tick = fn; timers.count++; return 1; }, encodeURIComponent,
  );
  return { win, doc, video, player, loc, timers, tick: () => tick?.() };
}

describe('the YouTube page script', () => {
  it('reports what is playing: title, whole seconds played, length', () => {
    const p = page();
    p.tick();
    expect(core(p.loc.hash)).toBe('#ff-playing&t=Lofi%20Radio&p=12&d=300');
  });

  it('strips the notification count and the site name from the title', () => {
    const p = page({ title: '(3) Rain on a window - YouTube' });
    p.tick();
    expect(p.loc.hash).toContain('&t=Rain%20on%20a%20window&');
  });

  it('un-mutes through YouTube\'s own player and sets its volume, not only the video element', () => {
    const p = page();
    p.video.muted = true;
    p.player.muted = true;
    p.tick();
    expect(p.player.unMute).toHaveBeenCalled();
    expect(p.player.setVolume).toHaveBeenCalledWith(40);
    expect(p.video.muted).toBe(false);
    expect(p.video.volume).toBeCloseTo(0.4);
  });

  it('works without YouTube\'s player object (it still un-mutes the video)', () => {
    const p = page({ withPlayer: false });
    p.video.muted = true;
    p.tick();
    expect(p.video.muted).toBe(false);
  });

  it('follows the volume the app asks for', () => {
    const p = page();
    p.win.__ff.volume = 70;
    p.tick();
    expect(p.player.setVolume).toHaveBeenCalledWith(70);
    expect(p.video.volume).toBeCloseTo(0.7);
  });

  it('volume 0 mutes on purpose and is not reported as a problem', () => {
    const p = page();
    p.win.__ff.volume = 0;
    p.tick();
    p.tick();
    p.tick();
    expect(p.player.mute).toHaveBeenCalled();
    expect(p.loc.hash).not.toContain('&m=1');
  });

  it('says it is silent when YouTube keeps muting the sound again', () => {
    const p = page();
    p.video.muted = true; p.tick(); // first time: fixed, not yet a pattern
    expect(p.loc.hash).not.toContain('&m=1');
    p.video.muted = true; p.tick(); // muted again right after: now it is
    expect(p.loc.hash).toContain('&m=1');
    expect(p.video.muted).toBe(false); // and it keeps un-muting
  });

  it('stops saying silent once the sound stays on', () => {
    const p = page();
    p.video.muted = true; p.tick();
    p.video.muted = true; p.tick();
    expect(p.loc.hash).toContain('&m=1');
    p.tick(); // nothing muted it this time
    expect(p.loc.hash).not.toContain('&m=1');
  });

  it('notices a video whose volume was reset to 0 by the player', () => {
    const p = page();
    p.video.volume = 0; p.tick();
    p.video.volume = 0; p.tick();
    expect(p.loc.hash).toContain('&m=1');
    expect(p.video.volume).toBeCloseTo(0.4);
  });

  it('a live stream has no length, so the app can show "Live" instead of a bar', () => {
    const p = page({ duration: Infinity });
    p.tick();
    expect(core(p.loc.hash)).toBe('#ff-playing&t=Lofi%20Radio&p=12');
  });

  it('paused means paused, with the position kept and never "silent"', () => {
    const p = page();
    p.win.__ff.paused = true;
    p.video.muted = true; p.tick();
    p.video.muted = true; p.tick();
    expect(p.video.paused).toBe(true);
    expect(core(p.loc.hash)).toBe('#ff-paused&t=Lofi%20Radio&p=12&d=300');
  });

  it('starts a video that is not playing and reports it as loading', () => {
    const p = page();
    p.video.paused = true;
    p.player.playVideo.mockImplementation(() => {}); // YouTube has not started it yet
    p.video.play.mockImplementation(() => Promise.resolve());
    p.tick();
    expect(p.player.playVideo).toHaveBeenCalled();
    expect(p.loc.hash).toContain('#ff-loading');
  });

  it('reports loading while there is no video yet, then an error after thirty seconds', () => {
    const p = page();
    p.doc.hasVideo = false;
    p.tick();
    expect(p.loc.hash).toBe('#ff-loading&t=Lofi%20Radio');
    for (let i = 0; i < 30; i++) p.tick();
    expect(p.loc.hash).toContain('#ff-error');
  });

  it('un-mutes at once when the video is muted, without waiting for the timer', () => {
    const p = page();
    p.tick(); // the first tick finds the video and starts watching it
    p.video.muted = true;
    p.player.muted = true;
    p.video.emit('volumechange');
    expect(p.video.muted).toBe(false);
    expect(p.player.unMute).toHaveBeenCalled();
  });

  it('un-mutes at once when the player zeroes the volume', () => {
    const p = page();
    p.tick();
    p.video.volume = 0;
    p.video.emit('volumechange');
    expect(p.video.volume).toBeCloseTo(0.4);
  });

  it('a mute fixed by an event still counts, so repeated muting is reported as silent', () => {
    const p = page();
    p.tick();
    p.video.muted = true; p.video.emit('volumechange'); p.tick();
    p.video.muted = true; p.video.emit('volumechange'); p.tick();
    expect(p.loc.hash).toContain('&m=1');
  });

  it('leaves the sound alone on purpose when volume is 0 or paused (no event un-mute)', () => {
    const p = page();
    p.tick();
    p.win.__ff.volume = 0;
    p.video.muted = true;
    p.video.emit('volumechange');
    expect(p.player.unMute).not.toHaveBeenCalled();
    p.win.__ff.volume = 40; p.win.__ff.paused = true;
    p.video.emit('volumechange');
    expect(p.player.unMute).not.toHaveBeenCalled();
  });

  it('listens to a new video element when YouTube swaps it, and only listens once per element', () => {
    const p = page();
    p.tick(); p.tick(); p.tick();
    expect(p.video.listeners['volumechange']).toHaveLength(1);
  });

  it('the app can run a check from outside without shortening the thirty second wait', () => {
    const p = page();
    p.doc.hasVideo = false;
    for (let i = 0; i < 40; i++) p.win.__ff.tick();
    expect(p.loc.hash).toBe('#ff-loading&t=Lofi%20Radio');
    p.doc.hasVideo = true;
    p.video.muted = true;
    p.win.__ff.tick();
    expect(p.video.muted).toBe(false);
  });

  it('seeks through YouTube\'s player, clamped inside the video', () => {
    const p = page();
    p.win.__ff.seek(120);
    expect(p.player.seekTo).toHaveBeenLastCalledWith(120, true);
    p.win.__ff.seek(99999);
    expect(p.player.seekTo).toHaveBeenLastCalledWith(299, true);
  });

  it('without YouTube\'s player object it pauses and plays the video element itself', () => {
    const p = page({ withPlayer: false });
    p.win.__ff.paused = true; p.tick();
    expect(p.video.pause).toHaveBeenCalled();
    p.win.__ff.paused = false; p.tick();
    expect(p.video.play).toHaveBeenCalled();
  });

  it('seeks the video element itself when there is no YouTube player object', () => {
    const p = page({ withPlayer: false });
    p.win.__ff.seek(45);
    expect(p.video.currentTime).toBe(45);
  });

  it('ignores a seek that is not a sane number, or when there is no video', () => {
    const p = page();
    for (const bad of [-1, NaN, Infinity, '12' as any, null as any]) p.win.__ff.seek(bad);
    expect(p.player.seekTo).not.toHaveBeenCalled();
    p.doc.hasVideo = false;
    p.win.__ff.seek(10);
    expect(p.player.seekTo).not.toHaveBeenCalled();
  });

  it('pauses and resumes through YouTube\'s player so its own state stays in step', () => {
    const p = page();
    p.win.__ff.paused = true;
    p.tick();
    expect(p.player.pauseVideo).toHaveBeenCalled();
    expect(p.video.paused).toBe(true);
    p.win.__ff.paused = false;
    p.tick();
    expect(p.player.playVideo).toHaveBeenCalled();
    expect(p.video.paused).toBe(false);
  });

  it('after a pause and a resume the sound is on again, also when YouTube muted it on the way', () => {
    const p = page();
    p.tick();
    p.win.__ff.paused = true; p.tick();
    p.video.muted = true; p.player.muted = true; // YouTube mutes while it is paused
    p.win.__ff.paused = false;
    p.player.playVideo.mockImplementation(() => { p.video.paused = false; p.video.muted = true; p.player.muted = true; }); // and again as it resumes
    p.video.paused = true;
    p.tick();
    expect(p.video.paused).toBe(false);
    expect(p.video.muted).toBe(false);
    expect(p.player.unMute).toHaveBeenCalled();
    expect(p.player.setVolume).toHaveBeenLastCalledWith(40);
  });

  it('does not re-set a volume YouTube already has, and does not touch the video volume then', () => {
    const p = page();
    p.player.getVolume = () => 40;
    p.video.volume = 0.2336; // YouTube's own curve for 40: it must be left alone
    p.tick(); p.tick(); p.tick();
    expect(p.player.setVolume).not.toHaveBeenCalled();
    expect(p.video.volume).toBeCloseTo(0.2336);
  });

  it('sets the volume when YouTube has a different one, and repairs a zeroed video volume', () => {
    const p = page();
    p.player.getVolume = () => 10;
    p.tick();
    expect(p.player.setVolume).toHaveBeenCalledWith(40);
    p.video.volume = 0;
    p.tick();
    expect(p.video.volume).toBeCloseTo(0.4);
  });

  it('a mute flag that stays set on YouTube\'s side is cleared now and then, not every tick', () => {
    vi.useFakeTimers();
    const p = page();
    p.player.unMute.mockImplementation(() => {}); // the flag does not clear
    p.player.muted = true;
    p.tick(); p.tick(); p.tick();
    expect(p.player.unMute).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(6000);
    p.tick();
    expect(p.player.unMute).toHaveBeenCalledTimes(2);
    expect(p.loc.hash).not.toContain('&m=1'); // the video itself was never muted
    vi.useRealTimers();
  });

  describe('a video that stops moving (the recovery ladder)', () => {
    const frozen = () => {
      vi.useFakeTimers();
      const p = page();
      p.tick(); // first look: remembers the position
      p.player.playVideo.mockClear();
      return p;
    };
    const after = (p: ReturnType<typeof page>, ms: number) => { vi.advanceTimersByTime(ms); p.tick(); };

    it('says "loading", never "playing", once the position has been frozen for three seconds', () => {
      const p = frozen();
      after(p, 2000);
      expect(p.loc.hash).toContain('#ff-playing');
      after(p, 1500);
      expect(p.loc.hash).toContain('#ff-loading');
      vi.useRealTimers();
    });

    it('rung 1, after 4 s: pushes playback again', () => {
      const p = frozen();
      after(p, 3500);
      expect(p.player.playVideo).not.toHaveBeenCalled();
      after(p, 1000);
      expect(p.player.playVideo).toHaveBeenCalledTimes(1);
      after(p, 1000);
      expect(p.player.playVideo).toHaveBeenCalledTimes(1); // once per rung
      vi.useRealTimers();
    });

    it('rung 2, after 9 s: seeks to the same spot again to make the player fetch it', () => {
      const p = frozen();
      after(p, 5000);
      expect(p.player.seekTo).not.toHaveBeenCalled();
      after(p, 5000);
      expect(p.player.seekTo).toHaveBeenCalledWith(12.7, true);
      vi.useRealTimers();
    });

    describe('during an ad', () => {
      const inAd = () => {
        const p = frozen();
        // The music played to 12.7 s, then an ad took over the <video> and its position froze at 0.
        p.player.ad = true;
        p.video.currentTime = 0;
        p.tick();
        p.player.playVideo.mockClear();
        return p;
      };

      it('says so in the report', () => {
        const p = inAd();
        expect(p.loc.hash).toContain('&a=1');
        p.player.ad = false;
        p.tick();
        expect(p.loc.hash).not.toContain('&a=1');
        vi.useRealTimers();
      });

      it('ignores a seek from the app (it would seek the ad and be remembered as the music\'s place)', () => {
        const p = inAd();
        p.win.__ff.seek(24);
        expect(p.player.seekTo).not.toHaveBeenCalled();
        p.player.ad = false;
        p.video.currentTime = 12.7;
        p.win.__ff.seek(24);
        expect(p.player.seekTo).toHaveBeenCalledWith(24, true);
        vi.useRealTimers();
      });

      it('only pushes playback: no seek and no reload, however long the ad stalls (up to the give-up time)', () => {
        const p = inAd();
        after(p, 5000);
        expect(p.player.playVideo).toHaveBeenCalledTimes(1);
        after(p, 60000);
        after(p, 60000);
        expect(p.player.seekTo).not.toHaveBeenCalled();
        expect(p.loc.reload).not.toHaveBeenCalled();
        vi.useRealTimers();
      });

      it('gives up on an ad stuck for minutes: reloads, remembering the music\'s place, not the ad\'s', () => {
        const p = inAd();
        after(p, 241000);
        expect(p.loc.reload).toHaveBeenCalledTimes(1);
        expect(sessionStorage.getItem('ffpos')).toBe('12');
        sessionStorage.removeItem('ffpos');
        vi.useRealTimers();
      });

      it('does not jump the ad to the remembered place; it goes back once the real video plays', () => {
        vi.useFakeTimers();
        sessionStorage.setItem('ffpos', '90');
        const p = page();
        p.player.ad = true;
        p.video.currentTime = 2;
        p.tick();
        vi.advanceTimersByTime(3000);
        p.video.currentTime = 4;
        p.tick();
        expect(p.player.seekTo).not.toHaveBeenCalled();
        expect(sessionStorage.getItem('ffpos')).toBe('90');
        p.player.ad = false;
        p.video.currentTime = 1;
        p.tick();
        vi.advanceTimersByTime(2000);
        p.video.currentTime = 3;
        p.tick();
        expect(p.player.seekTo).toHaveBeenCalledWith(90, true);
        vi.useRealTimers();
      });
    });

    it('rung 3, after 16 s: reloads the page, remembers the place, and not again within 45 s', () => {
      const p = frozen();
      after(p, 17000);
      expect(p.loc.reload).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem('ffpos')).toBe('12');
      after(p, 20000);
      expect(p.loc.reload).toHaveBeenCalledTimes(1);
      sessionStorage.removeItem('ffpos');
      vi.useRealTimers();
    });

    it('starts the ladder over once the video moves again', () => {
      const p = frozen();
      after(p, 5000);
      expect(p.player.playVideo).toHaveBeenCalledTimes(1);
      p.video.currentTime = 20; p.tick(); // moving again
      expect(p.loc.hash).toContain('#ff-playing');
      p.player.playVideo.mockClear();
      after(p, 5000); // frozen again: rung 1 is available again
      expect(p.player.playVideo).toHaveBeenCalledTimes(1);
      vi.useRealTimers();
    });

    it('is left alone while the position keeps moving, and while paused', () => {
      const p = frozen();
      for (let t = 1; t <= 6; t++) { vi.advanceTimersByTime(10000); p.video.currentTime = 12 + t * 10; p.tick(); }
      expect(p.loc.reload).not.toHaveBeenCalled();
      expect(p.player.seekTo).not.toHaveBeenCalled();
      p.win.__ff.paused = true;
      after(p, 90000);
      expect(p.loc.reload).not.toHaveBeenCalled();
      expect(p.loc.hash).toContain('#ff-paused');
      vi.useRealTimers();
    });

    it('does not use the ladder while offline, and starts at once when the connection returns', () => {
      const p = frozen();
      vi.stubGlobal('navigator', { onLine: false });
      after(p, 30000);
      expect(p.loc.reload).not.toHaveBeenCalled();
      expect(p.loc.hash).toContain('#ff-loading');
      vi.stubGlobal('navigator', { onLine: true });
      (p.win.listeners['online'] ?? []).forEach((fn: () => void) => fn());
      expect(p.player.playVideo).toHaveBeenCalledTimes(0); // moving state is judged from here on, not punished
      after(p, 5000);
      expect(p.player.playVideo).toHaveBeenCalledTimes(1);
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });
  });

  describe('a seek that never arrives (the position frozen after a jump)', () => {
    it('is repeated after 4 s and kept through a reload, so the user still ends up where they clicked', () => {
      vi.useFakeTimers();
      const p = page({ duration: 3600 });
      p.tick();
      p.win.__ff.seek(1169);
      expect(p.player.seekTo).toHaveBeenLastCalledWith(1169, true);
      p.player.seekTo.mockClear();
      p.video.currentTime = 1169; p.video.seeking = true; // the element jumped but no data arrives
      vi.advanceTimersByTime(1000); p.tick(); // sees the new position: the stall clock starts here
      vi.advanceTimersByTime(4500); p.tick();
      expect(p.player.seekTo).toHaveBeenCalledWith(1169, true); // rung 1 repeats the seek, not just "play"
      vi.advanceTimersByTime(17000); p.tick();
      expect(p.loc.reload).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem('ffpos')).toBe('1169');
      sessionStorage.removeItem('ffpos');
      vi.useRealTimers();
    });

    it('is forgotten once the video has really moved on from the spot', () => {
      vi.useFakeTimers();
      const p = page({ duration: 3600 });
      p.tick();
      p.win.__ff.seek(500);
      p.video.currentTime = 500; p.tick();
      p.video.currentTime = 502; vi.advanceTimersByTime(1000); p.tick(); // arrived and playing
      p.player.seekTo.mockClear();
      vi.advanceTimersByTime(5000); p.tick(); // an ordinary stall later: re-play, not re-seek to 500
      expect(p.player.seekTo).not.toHaveBeenCalledWith(500, true);
      vi.useRealTimers();
    });
  });

  describe('the small things that silently stop music', () => {
    it('a single video that ends starts again from the beginning', () => {
      const p = page();
      p.tick();
      p.video.ended = true; p.video.paused = true;
      p.player.getPlaylist = () => null;
      p.tick();
      expect(p.player.seekTo).toHaveBeenCalledWith(0, true);
      expect(p.player.playVideo).toHaveBeenCalled();
    });

    it('the end of an item in a playlist is left to YouTube (it plays the next one)', () => {
      const p = page();
      p.tick();
      p.video.ended = true;
      p.player.getPlaylist = () => ['a', 'b', 'c'];
      p.tick();
      expect(p.player.seekTo).not.toHaveBeenCalledWith(0, true);
    });

    it('answers "Continue watching?" by pressing its confirm button, at most every five seconds', () => {
      vi.useFakeTimers();
      const confirm = { click: vi.fn() };
      const p = page({ confirm });
      p.tick(); p.tick();
      expect(confirm.click).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(6000); p.tick();
      expect(confirm.click).toHaveBeenCalledTimes(2);
      vi.useRealTimers();
    });
  });

  it('goes back to the remembered place after a reload, but only once the video has really been playing', () => {
    vi.useFakeTimers();
    sessionStorage.setItem('ffpos', '120');
    const p = page({ duration: 3600 });
    p.video.currentTime = 0.1; // still setting up: a seek now would be undone by YouTube starting from 0
    p.tick();
    expect(p.player.seekTo).not.toHaveBeenCalled();
    p.video.currentTime = 1; vi.advanceTimersByTime(1000); p.tick(); // started playing
    expect(p.player.seekTo).not.toHaveBeenCalled(); // not yet: give it a moment
    p.video.currentTime = 3; vi.advanceTimersByTime(1500); p.tick();
    expect(p.player.seekTo).toHaveBeenCalledWith(120, true);
    expect(sessionStorage.getItem('ffpos')).toBeNull();
    vi.useRealTimers();
  });

  it('reports the player\'s quality, state, ad flag and size for the player log', () => {
    const p = page();
    p.player.getPlaybackQuality = () => 'tiny';
    (p.player as any).getPlayerState = () => 1;
    (p.player as any).getBoundingClientRect = () => ({ width: 480.4, height: 270 });
    p.tick();
    expect(p.loc.hash).toMatch(/&dq=tiny\.1\.0\.480x270&dg=/);
  });

  it('starts the video again at once when the page becomes visible after being hidden', () => {
    const p = page();
    p.tick();
    p.video.paused = true; // WebKit left it paused when the page was hidden
    (p.doc.docListeners['visibilitychange'] ?? []).forEach((fn) => fn());
    expect(p.player.playVideo).toHaveBeenCalled();
    expect(p.video.paused).toBe(false);
  });

  it('asks YouTube for its lowest picture quality, since the video is never seen', () => {
    const p = page();
    p.tick();
    expect(p.player.setPlaybackQualityRange).toHaveBeenCalledWith('tiny', 'tiny');
    expect(p.player.setPlaybackQuality).toHaveBeenCalledWith('tiny');
  });

  it('asks again no more than every 30 s (changing quality mid-stream makes the player drop its buffer)', () => {
    vi.useFakeTimers();
    const p = page();
    p.tick(); p.tick(); p.tick();
    expect(p.player.setPlaybackQualityRange).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10000); p.tick();
    expect(p.player.setPlaybackQualityRange).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(21000); p.tick();
    expect(p.player.setPlaybackQualityRange).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('leaves the quality alone once YouTube reports it is already the lowest', () => {
    vi.useFakeTimers();
    const p = page();
    p.player.getPlaybackQuality = () => 'tiny';
    p.tick();
    vi.advanceTimersByTime(60000); p.tick();
    expect(p.player.setPlaybackQualityRange).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('works without YouTube\'s player object (no quality call to make)', () => {
    const p = page({ withPlayer: false });
    expect(() => p.tick()).not.toThrow();
  });

  it('does not re-assign muted or volume when they are already right (it makes WebKit redo the audio session)', () => {
    const p = page();
    const sets: string[] = [];
    let muted = false, volume = 0.4;
    Object.defineProperty(p.video, 'muted', { get: () => muted, set: (x) => { sets.push('muted'); muted = x; } });
    Object.defineProperty(p.video, 'volume', { get: () => volume, set: (x) => { sets.push('volume'); volume = x; } });
    p.player.getVolume = () => 40;
    p.tick(); p.tick(); p.tick();
    expect(sets).toEqual([]);
  });

  it('puts buffer, ready state, network state and visibility in the report for the player log', () => {
    const p = page();
    p.video.buffered = { length: 1, start: () => 0, end: () => 30 };
    p.video.networkState = 2;
    p.video.playbackRate = 1;
    p.tick();
    // 30 s buffered, playhead at 12.7; not seeking; recovery rung 0
    expect(p.loc.hash).toMatch(/&dg=17\.4\.2\.v\.0\.0&/);
    // Why a buffered video may not advance: playing (0), rate 100 %, no focus (0), not muted (0), size unknown (?).
    expect(p.loc.hash).toMatch(/&dx=0\.100\.0\.0\.\?$/);
  });

  it('the log says when the video is paused or slowed, to explain a crawling ad', () => {
    const p = page();
    p.win.__ff.paused = true; // the page pauses the video on purpose
    p.video.playbackRate = 0.5;
    p.tick();
    expect(p.loc.hash).toMatch(/&dx=1\.50\.0\.0\.\?$/);
  });

  it('does nothing inside an embedded frame, and only starts once per page', () => {
    expect(page({ top: false }).timers.count).toBe(0);
    const p = page();
    expect(p.timers.count).toBe(1);
  });
});
