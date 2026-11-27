import { describe, expect, it } from 'vitest';
import {
  QUOTES, RECENT_WINDOW, authorOf, isLiked, likedQuotes, mergeLikes, pickQuote, pushRecent,
  quoteById, sameLikes, sanitizeLikes, searchQuotes, setLike,
} from './quotes';

describe('quote library', () => {
  it('has at least 150 quotes with unique, stable, sequential ids and unique texts', () => {
    expect(QUOTES.length).toBeGreaterThanOrEqual(150);
    expect(QUOTES[0]?.id).toBe('q001');
    expect(QUOTES.at(-1)?.id).toBe(`q${String(QUOTES.length).padStart(3, '0')}`);
    expect(new Set(QUOTES.map((q) => q.id)).size).toBe(QUOTES.length);
    expect(new Set(QUOTES.map((q) => q.text.toLowerCase())).size).toBe(QUOTES.length);
  });

  it('every quote is a clean single line of reasonable length', () => {
    for (const q of QUOTES) {
      expect(q.text.trim()).toBe(q.text);
      expect(q.text).not.toMatch(/[\n\r\t]/);
      expect(q.text.length).toBeGreaterThan(5);
      expect(q.text.length).toBeLessThan(200);
    }
  });

  it('the first quote id never changes (likes are stored by id)', () => {
    expect(quoteById('q001')?.text).toBe('It is not that we have a short time to live, but that we waste a lot of it.');
    expect(quoteById('q001')?.author).toBe('Seneca');
  });

  it('original lines are credited to FocusFlow', () => {
    const original = QUOTES.find((q) => !q.author)!;
    expect(authorOf(original)).toBe('FocusFlow');
  });

  it('looks quotes up by id and rejects unknown ids', () => {
    expect(quoteById('q002')).not.toBeNull();
    expect(quoteById('nope')).toBeNull();
    expect(quoteById(null)).toBeNull();
    expect(quoteById('')).toBeNull();
  });
});

describe('pickQuote', () => {
  it('is deterministic with an injected random source', () => {
    expect(pickQuote([], () => 0).id).toBe('q001');
    expect(pickQuote([], () => 0.999999).id).toBe(QUOTES.at(-1)?.id);
  });

  it('never repeats a recently shown quote until the window is used up', () => {
    let recent: string[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < RECENT_WINDOW; i++) {
      const q = pickQuote(recent);
      expect(seen.has(q.id)).toBe(false);
      seen.add(q.id);
      recent = pushRecent(recent, q.id);
    }
    expect(seen.size).toBe(RECENT_WINDOW);
  });

  it('skips exactly the recent ones', () => {
    const recent = QUOTES.slice(0, 10).map((q) => q.id);
    expect(pickQuote(recent, () => 0).id).toBe('q011');
  });

  it('works with a tiny pool and with everything recent', () => {
    const pool = QUOTES.slice(0, 2);
    expect(pickQuote(['q001'], () => 0, pool).id).toBe('q002');
    expect(['q001', 'q002']).toContain(pickQuote(['q001', 'q002'], () => 0.5, pool).id);
    expect(pickQuote([], () => 0, QUOTES.slice(0, 1)).id).toBe('q001');
  });

  it('pushRecent keeps order, drops duplicates and caps the length', () => {
    expect(pushRecent(['a', 'b'], 'a')).toEqual(['b', 'a']);
    const many = Array.from({ length: 200 }, (_, i) => `q${i}`);
    expect(pushRecent(many, 'x')).toHaveLength(RECENT_WINDOW);
  });
});

describe('likes', () => {
  it('like and unlike, newest first', () => {
    let l = setLike({}, 'q003', true, 100);
    l = setLike(l, 'q001', true, 200);
    expect(isLiked(l, 'q003')).toBe(true);
    expect(likedQuotes(l).map((q) => q.id)).toEqual(['q001', 'q003']);
    l = setLike(l, 'q001', false, 300);
    expect(isLiked(l, 'q001')).toBe(false);
    expect(likedQuotes(l).map((q) => q.id)).toEqual(['q003']);
  });

  it('ignores unknown quote ids', () => {
    expect(setLike({}, 'q999999', true, 1)).toEqual({});
  });

  it('merge: the newest write per quote wins, in both directions', () => {
    const a = { q001: 100, q002: 500 };
    const b = { q001: -200, q002: -300, q003: 50 };
    expect(mergeLikes(a, b)).toEqual({ q001: -200, q002: 500, q003: 50 });
    expect(mergeLikes(b, a)).toEqual({ q001: -200, q002: 500, q003: 50 });
  });

  it('merge is idempotent and keeps a on ties', () => {
    const a = { q001: 100 };
    expect(mergeLikes(a, a)).toEqual(a);
    expect(mergeLikes({ q001: 100 }, { q001: -100 })).toEqual({ q001: 100 });
  });

  it('an unlike on one device beats an older like on another (tombstone)', () => {
    const phone = setLike({}, 'q005', true, 1000);
    const mac = setLike(phone, 'q005', false, 2000);
    expect(isLiked(mergeLikes(phone, mac), 'q005')).toBe(false);
  });

  it('sanitizeLikes keeps only well-formed entries', () => {
    expect(sanitizeLikes({ q001: 5, q12: 5, evil: 1, q002: 'x', q003: 0, q004: -7, q005: NaN })).toEqual({ q001: 5, q004: -7 });
    expect(sanitizeLikes(null)).toEqual({});
    expect(sanitizeLikes([1, 2])).toEqual({});
  });

  it('liked list skips ids from a newer library', () => {
    expect(likedQuotes({ q001: 5, q99999: 9 }).map((q) => q.id)).toEqual(['q001']);
  });

  it('sameLikes compares by content', () => {
    expect(sameLikes({ q001: 1 }, { q001: 1 })).toBe(true);
    expect(sameLikes({ q001: 1 }, { q001: 2 })).toBe(false);
    expect(sameLikes({}, { q001: 1 })).toBe(false);
  });
});

describe('searchQuotes', () => {
  it('matches text and author, case-insensitively', () => {
    expect(searchQuotes('seneca').every((q) => q.author === 'Seneca')).toBe(true);
    expect(searchQuotes('GRAMMAR').length).toBeGreaterThan(0);
    expect(searchQuotes('focusflow').length).toBeGreaterThan(100);
    expect(searchQuotes('   ').length).toBe(QUOTES.length);
    expect(searchQuotes('zzzzzz-nothing')).toEqual([]);
  });
});
