import { describe, expect, it, vi } from 'vitest';
import script from '../../src-tauri/src/player_page.js?raw';

/** A stand-in for the hidden YouTube page: a video element, YouTube's own player object, the URL. */
function page(over: { duration?: number; withPlayer?: boolean; top?: boolean; title?: string } = {}) {
  const video: Record<string, any> = {
    muted: false, volume: 0.4, paused: false, currentTime: 12.7, duration: over.duration ?? 300,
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
    getVolume: undefined as undefined | (() => number),
    pauseVideo: vi.fn(() => { video.paused = true; }),
    playVideo: vi.fn(() => { video.paused = false; }),
  };
  const doc = {
    title: over.title ?? 'Lofi Radio - YouTube',
    hasVideo: true,
    querySelector: (sel: string) => (sel === 'video' ? (doc.hasVideo ? video : null) : null),
    getElementById: (id: string) => (id === 'movie_player' && over.withPlayer !== false ? player : null),
  };
  const loc = { hash: '', pathname: '/watch', search: '?v=abc' };
  const hist = { state: null, replaceState: (_s: unknown, _t: unknown, url: string) => { loc.hash = url.slice(url.indexOf('#')); } };
  const win: Record<string, any> = {};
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
    expect(p.loc.hash).toBe('#ff-playing&t=Lofi%20Radio&p=12&d=300');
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
    expect(p.loc.hash).toBe('#ff-playing&t=Lofi%20Radio&p=12');
  });

  it('paused means paused, with the position kept and never "silent"', () => {
    const p = page();
    p.win.__ff.paused = true;
    p.video.muted = true; p.tick();
    p.video.muted = true; p.tick();
    expect(p.video.paused).toBe(true);
    expect(p.loc.hash).toBe('#ff-paused&t=Lofi%20Radio&p=12&d=300');
  });

  it('starts a video that is not playing and reports it as loading', () => {
    const p = page();
    p.video.paused = true;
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

  it('does nothing inside an embedded frame, and only starts once per page', () => {
    expect(page({ top: false }).timers.count).toBe(0);
    const p = page();
    expect(p.timers.count).toBe(1);
  });
});
