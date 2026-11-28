import { describe, expect, it, vi } from 'vitest';
import script from '../../src-tauri/src/player_page.js?raw';

/** A stand-in for the hidden YouTube page: a video element, YouTube's own player object, the URL. */
function page(over: { duration?: number; withPlayer?: boolean; top?: boolean; title?: string } = {}) {
  const video: Record<string, any> = {
    muted: false, volume: 0.4, paused: false, currentTime: 12.7, duration: over.duration ?? 300,
    pause: vi.fn(() => { video.paused = true; }),
    play: vi.fn(() => { video.paused = false; return Promise.resolve(); }),
  };
  const player: Record<string, any> = {
    muted: false,
    isMuted: () => player.muted,
    unMute: vi.fn(() => { player.muted = false; }),
    mute: vi.fn(() => { player.muted = true; }),
    setVolume: vi.fn(),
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
    expect(p.video.pause).toHaveBeenCalled();
    expect(p.loc.hash).toBe('#ff-paused&t=Lofi%20Radio&p=12&d=300');
  });

  it('starts a video that is not playing and reports it as loading', () => {
    const p = page();
    p.video.paused = true;
    p.tick();
    expect(p.video.play).toHaveBeenCalled();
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

  it('does nothing inside an embedded frame, and only starts once per page', () => {
    expect(page({ top: false }).timers.count).toBe(0);
    const p = page();
    expect(p.timers.count).toBe(1);
  });
});
