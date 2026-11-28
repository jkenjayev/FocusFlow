/** What to play: one video, a playlist, or a video inside a playlist. At least one id is set. */
export interface YouTubeSource {
  videoId?: string;
  playlistId?: string;
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,60}$/;
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com']);

export function isVideoId(s: string): boolean {
  return VIDEO_ID.test(s);
}
export function isPlaylistId(s: string): boolean {
  return PLAYLIST_ID.test(s);
}

/**
 * Reads a pasted YouTube link (watch, youtu.be, shorts, embed, live, playlist) or a bare 11-character
 * video id. Only the ids are kept and validated, so nothing else from the text ever reaches the player.
 * Returns null for anything that is not a recognisable YouTube link.
 */
export function parseYouTubeLink(input: string): YouTubeSource | null {
  const text = input.trim();
  if (text.length === 0 || text.length > 400) return null;
  if (isVideoId(text)) return { videoId: text };

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  if (!HOSTS.has(host)) return null;

  const out: YouTubeSource = {};
  const list = url.searchParams.get('list');
  if (list && isPlaylistId(list)) out.playlistId = list;

  const segments = url.pathname.split('/').filter(Boolean);
  let candidate: string | null = null;
  if (host.endsWith('youtu.be')) candidate = segments[0] ?? null;
  else if (segments[0] === 'watch') candidate = url.searchParams.get('v');
  else if (['shorts', 'embed', 'live', 'v'].includes(segments[0] ?? '')) candidate = segments[1] ?? null;
  if (candidate && isVideoId(candidate)) out.videoId = candidate;

  return out.videoId || out.playlistId ? out : null;
}

/** The query for our local player page (ids only, already validated). */
export function playerQuery(src: YouTubeSource, volume: number): string {
  const q = new URLSearchParams();
  if (src.videoId) q.set('v', src.videoId);
  if (src.playlistId) q.set('list', src.playlistId);
  q.set('vol', String(Math.min(100, Math.max(0, Math.round(volume)))));
  return q.toString();
}
