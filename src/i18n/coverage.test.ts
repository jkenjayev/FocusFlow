import { describe, expect, it } from 'vitest';
import './messages';
import { LANGS, catalogOf, placeholdersOf, type Lang, type Message } from './index';

// Every source file, as text, to check that each t('key') in the code has a message.
const sources = import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const en = catalogOf('en');
const keys = Object.keys(en);
const textsOf = (m: Message): string[] => (typeof m === 'string' ? [m] : Object.values(m));

describe('translation coverage', () => {
  it('has messages', () => {
    expect(keys.length).toBeGreaterThan(20);
  });

  it.each(['ru', 'uz'] as const)('%s has every English key, and nothing extra', (lang) => {
    const cat = catalogOf(lang);
    expect(keys.filter((k) => !(k in cat)), 'missing').toEqual([]);
    expect(Object.keys(cat).filter((k) => !(k in en)), 'orphans').toEqual([]);
  });

  it.each(['ru', 'uz'] as const)('%s has no empty text', (lang) => {
    const empty = Object.entries(catalogOf(lang)).filter(([, m]) => textsOf(m).some((t) => t.trim() === ''));
    expect(empty.map(([k]) => k)).toEqual([]);
  });

  it.each(['ru', 'uz'] as const)('%s keeps the same {placeholders} as English', (lang) => {
    const cat = catalogOf(lang);
    const bad = keys.filter((k) => k in cat && placeholdersOf(en[k] as Message).join() !== placeholdersOf(cat[k] as Message).join());
    expect(bad).toEqual([]);
  });

  it('plural messages carry the forms their language needs', () => {
    const need: Record<Lang, string[]> = { en: ['one', 'other'], ru: ['one', 'few', 'many', 'other'], uz: ['other'] };
    const bad: string[] = [];
    for (const lang of LANGS) {
      for (const [k, m] of Object.entries(catalogOf(lang))) {
        if (typeof m === 'string') continue;
        for (const f of need[lang]) if (!(f in m)) bad.push(`${lang}:${k}:${f}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('a message is plural in every language or in none', () => {
    const bad = keys.filter((k) => (['ru', 'uz'] as const).some((l) => typeof catalogOf(l)[k] !== typeof en[k]));
    expect(bad).toEqual([]);
  });

  it('Uzbek is in the Latin script', () => {
    const cyr = Object.entries(catalogOf('uz')).filter(([, m]) => textsOf(m).some((t) => /[Ѐ-ӿ]/.test(t)));
    expect(cyr.map(([k]) => k)).toEqual([]);
  });

  it('Uzbek writes oʻ and gʻ with the modifier letter ʻ (U+02BB), never a straight or curly apostrophe', () => {
    const bad = Object.entries(catalogOf('uz')).filter(([, m]) => textsOf(m).some((t) => /[ogOG]['’‘`´]/.test(t)));
    expect(bad.map(([k]) => k)).toEqual([]);
  });

  it('Russian is written in Cyrillic (not left in English)', () => {
    const cat = catalogOf('ru');
    const latinOnly = keys.filter((k) => {
      const texts = textsOf(cat[k] as Message);
      // brand and app names may stay Latin
      return texts.every((t) => !/[Ѐ-ӿ]/.test(t) && /[A-Za-z]{4,}/.test(t.replace(/Notion|Obsidian|FocusFlow|Shortcuts|YouTube|Google|iCloud|Exchange|Spotify|Music|Mac|macOS|Markdown|Dataview/g, '')));
    });
    expect(latinOnly).toEqual([]);
  });

  it('every t("key") used in the code has an English message', () => {
    const used = new Map<string, string>();
    for (const [file, text] of Object.entries(sources)) {
      if (file.includes('/src/i18n/') || /\.test\.tsx?$/.test(file)) continue;
      for (const m of text.matchAll(/(?<![\w.$])t\(\s*['"]([a-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+)['"]/g)) used.set(m[1] as string, file);
    }
    const missing = [...used.entries()].filter(([k]) => !(k in en)).map(([k, f]) => `${k} (${f})`);
    expect(missing).toEqual([]);
  });
});
