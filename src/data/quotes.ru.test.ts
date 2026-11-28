import { describe, expect, it } from 'vitest';
import { QUOTES } from '../core/quotes';
import { AUTHORS_RU, QUOTES_RU } from './quotes.ru';

const CYRILLIC = /[Ѐ-ӿ]/;

describe('Russian quote library', () => {
  it('translates every quote id with non-empty Cyrillic text', () => {
    for (const q of QUOTES) {
      const ru = QUOTES_RU[q.id];
      expect(ru, q.id).toBeTruthy();
      expect(ru?.trim().length, q.id).toBeGreaterThan(0);
      expect(CYRILLIC.test(ru as string), q.id).toBe(true);
    }
  });

  it('covers every author used in the library', () => {
    const authors = new Set(QUOTES.map((q) => q.author).filter((a): a is string => !!a));
    for (const a of authors) {
      const ru = AUTHORS_RU[a];
      expect(ru, a).toBeTruthy();
      expect(CYRILLIC.test(ru as string), a).toBe(true);
    }
  });

  it('has no unknown keys in either map', () => {
    const ids = new Set(QUOTES.map((q) => q.id));
    const authors = new Set(QUOTES.map((q) => q.author).filter((a): a is string => !!a));
    expect(Object.keys(QUOTES_RU).filter((k) => !ids.has(k))).toEqual([]);
    expect(Object.keys(AUTHORS_RU).filter((k) => !authors.has(k))).toEqual([]);
  });

  it('never leaves the English text and keeps a card-friendly length', () => {
    for (const q of QUOTES) {
      const ru = QUOTES_RU[q.id] as string;
      expect(ru, q.id).not.toBe(q.text);
      expect(ru.length, q.id).toBeLessThanOrEqual(q.text.length * 1.6 + 20);
    }
  });

  it('has clean whitespace', () => {
    const all = [...Object.entries(QUOTES_RU), ...Object.entries(AUTHORS_RU)];
    for (const [k, v] of all) {
      expect(v, k).toBe(v.trim());
      expect(v, k).not.toMatch(/\s{2,}/);
    }
  });
});
