import { getActiveLanguage, type Lang } from '../i18n';
import { AUTHORS_RU, QUOTES_RU } from '../data/quotes.ru';
import { AUTHORS_UZ, QUOTES_UZ } from '../data/quotes.uz';
import { QUOTE_SOURCES } from '../data/quotes';

export interface Quote {
  /** Stable id: q001, q002, ... by position in the library. */
  id: string;
  text: string;
  /** Empty for the original FocusFlow lines. */
  author?: string;
}

export const QUOTES: readonly Quote[] = QUOTE_SOURCES.map(([text, author], i) => ({
  id: `q${String(i + 1).padStart(3, '0')}`,
  text,
  ...(author ? { author } : {}),
}));

const BY_ID = new Map(QUOTES.map((q) => [q.id, q]));

export function quoteById(id: string | null | undefined): Quote | null {
  return (id && BY_ID.get(id)) || null;
}

/** The quote's text in a language (English where there is no translation yet). */
export function quoteText(q: Quote, lang: Lang = getActiveLanguage()): string {
  if (lang === 'ru') return QUOTES_RU[q.id] ?? q.text;
  if (lang === 'uz') return QUOTES_UZ[q.id] ?? q.text;
  return q.text;
}

/** The author's name in a language; unattributed lines are by FocusFlow. */
export function authorOf(q: Quote, lang: Lang = getActiveLanguage()): string {
  if (!q.author) return 'FocusFlow';
  if (lang === 'ru') return AUTHORS_RU[q.author] ?? q.author;
  if (lang === 'uz') return AUTHORS_UZ[q.author] ?? q.author;
  return q.author;
}

/** How many recently shown quotes are skipped when picking the next one. */
export const RECENT_WINDOW = 60;

/**
 * Random quote that is not among the recently shown ones (so you see the whole library
 * before anything repeats). `rand` is injected so tests are deterministic.
 */
export function pickQuote(recent: readonly string[], rand: () => number = Math.random, pool: readonly Quote[] = QUOTES): Quote {
  const skip = new Set(recent.slice(-Math.min(RECENT_WINDOW, pool.length - 1)));
  const candidates = pool.filter((q) => !skip.has(q.id));
  const list = candidates.length > 0 ? candidates : pool;
  const i = Math.min(list.length - 1, Math.floor(rand() * list.length));
  return list[i] as Quote;
}

export function pushRecent(recent: readonly string[], id: string): string[] {
  return [...recent.filter((x) => x !== id), id].slice(-RECENT_WINDOW);
}

// ---- likes: a map id -> timestamp. Positive = liked at that time, negative = un-liked at that time.
// Last write wins per id, so a like on one device and an unlike on another resolve deterministically.

export type QuoteLikes = Record<string, number>;

export function setLike(likes: QuoteLikes, id: string, liked: boolean, now: number): QuoteLikes {
  if (!BY_ID.has(id)) return likes;
  return { ...likes, [id]: liked ? Math.abs(now) : -Math.abs(now) };
}

export function isLiked(likes: QuoteLikes, id: string | null | undefined): boolean {
  return !!id && (likes[id] ?? 0) > 0;
}

/** Liked quotes, most recently liked first. Unknown ids (from a newer library) are skipped. */
export function likedQuotes(likes: QuoteLikes): Quote[] {
  return Object.entries(likes)
    .filter(([id, ts]) => ts > 0 && BY_ID.has(id))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => BY_ID.get(id) as Quote);
}

/** Per-id newest write wins. Ties keep `a`. Returns a new object. */
export function mergeLikes(a: QuoteLikes, b: QuoteLikes): QuoteLikes {
  const out: QuoteLikes = { ...a };
  for (const [id, ts] of Object.entries(b)) {
    const cur = out[id];
    if (cur === undefined || Math.abs(ts) > Math.abs(cur)) out[id] = ts;
  }
  return out;
}

/** Keeps only well-formed entries of untrusted input (disk, Notion). */
export function sanitizeLikes(input: unknown): QuoteLikes {
  const out: QuoteLikes = {};
  if (typeof input !== 'object' || input === null) return out;
  for (const [id, ts] of Object.entries(input as Record<string, unknown>)) {
    if (/^q\d{3,5}$/.test(id) && typeof ts === 'number' && Number.isFinite(ts) && ts !== 0) out[id] = ts;
  }
  return out;
}

export function sameLikes(a: QuoteLikes, b: QuoteLikes): boolean {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

export function searchQuotes(query: string, pool: readonly Quote[] = QUOTES, lang: Lang = getActiveLanguage()): Quote[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...pool];
  // Matches the English original and the text shown in the current language.
  return pool.filter((x) =>
    [x.text, quoteText(x, lang), x.author ?? 'FocusFlow', authorOf(x, lang)].some((s) => s.toLowerCase().includes(q)),
  );
}
