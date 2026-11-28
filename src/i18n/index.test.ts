import { describe, expect, it } from 'vitest';
import {
  LANGS,
  intlLocale,
  isLang,
  placeholdersOf,
  registerMessages,
  resolveLanguage,
  setActiveLanguage,
  t,
  translate,
} from './index';

registerMessages({
  en: { 'test.hello': 'Hello, {name}!', 'test.sessions': { one: '{count} session', other: '{count} sessions' }, 'test.onlyEn': 'Only English' },
  ru: { 'test.hello': 'Привет, {name}!', 'test.sessions': { one: '{count} сессия', few: '{count} сессии', many: '{count} сессий', other: '{count} сессии' } },
  uz: { 'test.hello': 'Salom, {name}!', 'test.sessions': { one: '{count} seans', other: '{count} seans' } },
});

describe('resolveLanguage', () => {
  it('uses an explicit choice as it is', () => {
    expect(resolveLanguage('ru', ['en-US'])).toBe('ru');
    expect(resolveLanguage('uz', [])).toBe('uz');
  });

  it('follows the first device language that we have', () => {
    expect(resolveLanguage('system', ['ru-RU', 'en-US'])).toBe('ru');
    expect(resolveLanguage('system', ['de-DE', 'uz-Latn-UZ', 'en'])).toBe('uz');
    expect(resolveLanguage('system', ['uz_UZ'])).toBe('uz');
    expect(resolveLanguage('system', ['EN-gb'])).toBe('en');
  });

  it('falls back to English for an unknown or empty list', () => {
    expect(resolveLanguage('system', ['de-DE', 'fr'])).toBe('en');
    expect(resolveLanguage('system', [])).toBe('en');
    expect(resolveLanguage('system', ['', 'xx'])).toBe('en');
  });
});

describe('translate', () => {
  it('fills placeholders and keeps unknown ones visible', () => {
    expect(translate('en', 'test.hello', { name: 'Ada' })).toBe('Hello, Ada!');
    expect(translate('ru', 'test.hello', { name: 'Ада' })).toBe('Привет, Ада!');
    expect(translate('uz', 'test.hello')).toBe('Salom, {name}!');
  });

  it('falls back to English, then to the key', () => {
    expect(translate('ru', 'test.onlyEn')).toBe('Only English');
    expect(translate('uz', 'no.such.key')).toBe('no.such.key');
  });

  it('chooses plural forms per language', () => {
    const en = (n: number) => translate('en', 'test.sessions', { count: n });
    expect([en(1), en(2), en(0)]).toEqual(['1 session', '2 sessions', '0 sessions']);
    const ru = (n: number) => translate('ru', 'test.sessions', { count: n });
    expect([ru(1), ru(2), ru(5), ru(11), ru(21), ru(22), ru(25), ru(0)]).toEqual([
      '1 сессия', '2 сессии', '5 сессий', '11 сессий', '21 сессия', '22 сессии', '25 сессий', '0 сессий',
    ]);
    const uz = (n: number) => translate('uz', 'test.sessions', { count: n });
    expect([uz(1), uz(7)]).toEqual(['1 seans', '7 seans']);
  });

  it('treats a bad count as zero instead of crashing', () => {
    expect(translate('en', 'test.sessions', { count: Number.NaN })).toBe('NaN sessions');
    expect(() => translate('ru', 'test.sessions')).not.toThrow();
  });

  it('uses the active language for code outside React', () => {
    setActiveLanguage('ru');
    expect(t('test.hello', { name: 'Ада' })).toBe('Привет, Ада!');
    setActiveLanguage('en');
    expect(t('test.hello', { name: 'Ada' })).toBe('Hello, Ada!');
  });
});

describe('registerMessages', () => {
  it('accepts the same text again but rejects a conflicting one', () => {
    expect(() => registerMessages({ en: { 'test.hello': 'Hello, {name}!' }, ru: {}, uz: {} })).not.toThrow();
    expect(() => registerMessages({ en: { 'test.hello': 'Different' }, ru: {}, uz: {} })).toThrow(/Duplicate message key/);
  });
});

describe('helpers', () => {
  it('knows the three languages', () => {
    expect([...LANGS]).toEqual(['en', 'ru', 'uz']);
    expect(isLang('ru') && isLang('uz') && isLang('en')).toBe(true);
    expect(isLang('de') || isLang('system') || isLang(null)).toBe(false);
  });
  it('gives Intl tags', () => {
    expect([intlLocale('en'), intlLocale('ru'), intlLocale('uz')]).toEqual(['en-US', 'ru-RU', 'uz-Latn-UZ']);
  });
  it('lists placeholders for the coverage tests', () => {
    expect(placeholdersOf('{b} and {a} and {a}')).toEqual(['a', 'b']);
    expect(placeholdersOf({ one: '{count} x', other: '{count} xs of {name}' })).toEqual(['count', 'name']);
  });
});
