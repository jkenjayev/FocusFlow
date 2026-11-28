import { describe, expect, it } from 'vitest';
import { QUOTES } from '../core/quotes';
import { AUTHORS_UZ, QUOTES_UZ } from './quotes.uz';

const CYRILLIC = /[Ѐ-ӿ]/;
const BAD_APOSTROPHE = /[ogOG]['’‘`´]/;

const quoteEntries = Object.entries(QUOTES_UZ);
const authorEntries = Object.entries(AUTHORS_UZ);
const usedAuthors = [...new Set(QUOTES.flatMap((q) => (q.author ? [q.author] : [])))];
const allUzbekStrings = [...quoteEntries.map(([, v]) => v), ...authorEntries.map(([, v]) => v)];

describe('Uzbek quote translations', () => {
  it('has a non-empty translation for every quote id', () => {
    for (const q of QUOTES) {
      const uz = QUOTES_UZ[q.id];
      expect(uz, q.id).toBeTypeOf('string');
      expect(uz?.trim().length, q.id).toBeGreaterThan(0);
    }
    expect(quoteEntries.length).toBe(QUOTES.length);
  });

  it('has no keys for unknown quote ids', () => {
    const ids = new Set(QUOTES.map((q) => q.id));
    for (const [id] of quoteEntries) expect(ids.has(id), id).toBe(true);
  });

  it('translates every author used in the library and nothing else', () => {
    for (const a of usedAuthors) {
      const uz = AUTHORS_UZ[a];
      expect(uz, a).toBeTypeOf('string');
      expect(uz?.trim().length, a).toBeGreaterThan(0);
    }
    for (const [a] of authorEntries) expect(usedAuthors.includes(a), a).toBe(true);
  });

  it('is Latin script only (no Cyrillic)', () => {
    for (const s of allUzbekStrings) expect(s).not.toMatch(CYRILLIC);
  });

  it('writes oʻ and gʻ with U+02BB, never an ASCII or curly apostrophe', () => {
    for (const s of allUzbekStrings) expect(s).not.toMatch(BAD_APOSTROPHE);
  });

  it('is not left in English', () => {
    for (const q of QUOTES) expect(QUOTES_UZ[q.id], q.id).not.toBe(q.text);
  });

  it('is not much longer than the English (fits the quote card)', () => {
    for (const q of QUOTES) {
      const uz = QUOTES_UZ[q.id] ?? '';
      expect(uz.length, q.id).toBeLessThanOrEqual(Math.floor(q.text.length * 1.7) + 20);
    }
  });

  it('has clean whitespace: no double spaces, no leading or trailing spaces', () => {
    for (const s of allUzbekStrings) {
      expect(s.trim()).toBe(s);
      expect(s).not.toMatch(/\s{2,}/);
      expect(s).not.toMatch(/[\n\r\t]/);
    }
  });
});
