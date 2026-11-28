import { afterEach, describe, expect, it, vi } from 'vitest';
import { getActiveLanguage, setActiveLanguage, translate, type Lang } from '../i18n';
import { dayTitle, phaseLabel, shortDayLabel, timeOfDay } from '../ui/phaseStyle';
import { formatClock, formatMinutes, localDayKey } from './format';
import { assessBreakHealth, type PeriodTotals } from './stats';

afterEach(() => {
  vi.restoreAllMocks();
  setActiveLanguage('en');
});

// Local-time dates, so the tests do not depend on the machine's time zone.
const at = (h: number, m = 0, day = 15) => new Date(2026, 10, day, h, m).getTime(); // Sunday 15 November 2026
const noon17 = at(12, 0, 17);

describe('formatMinutes follows the language', () => {
  it('keeps the English output unchanged', () => {
    expect(formatMinutes(0, 'en')).toBe('0m');
    expect(formatMinutes(25, 'en')).toBe('25m');
    expect(formatMinutes(59.6, 'en')).toBe('1h');
    expect(formatMinutes(120, 'en')).toBe('2h');
    expect(formatMinutes(100, 'en')).toBe('1h 40m');
  });

  it('writes Russian units', () => {
    expect(formatMinutes(25, 'ru')).toBe('25 мин');
    expect(formatMinutes(120, 'ru')).toBe('2 ч');
    expect(formatMinutes(100, 'ru')).toBe('1 ч 40 мин');
  });

  it('writes Uzbek units', () => {
    expect(formatMinutes(25, 'uz')).toBe('25 daq');
    expect(formatMinutes(120, 'uz')).toBe('2 soat');
    expect(formatMinutes(100, 'uz')).toBe('1 soat 40 daq');
  });

  it('uses the active language when none is given', () => {
    expect(formatMinutes(100)).toBe('1h 40m');
    setActiveLanguage('ru');
    expect(formatMinutes(100)).toBe('1 ч 40 мин');
    setActiveLanguage('uz');
    expect(formatMinutes(100)).toBe('1 soat 40 daq');
  });

  it('leaves the machine formats alone', () => {
    expect(formatClock(65)).toBe('01:05');
    expect(localDayKey(at(9, 5))).toBe('2026-11-15');
    setActiveLanguage('ru');
    expect(formatClock(1500)).toBe('25:00');
    expect(localDayKey(at(9, 5))).toBe('2026-11-15');
  });
});

describe('phaseLabel', () => {
  it('uses the shared phase words', () => {
    expect(phaseLabel('focus', 'en')).toBe('Focus');
    expect(phaseLabel('shortBreak', 'ru')).toBe('Короткий перерыв');
    expect(phaseLabel('longBreak', 'uz')).toBe('Uzoq tanaffus');
    setActiveLanguage('ru');
    expect(phaseLabel('longBreak')).toBe('Длинный перерыв');
  });
});

describe('timeOfDay', () => {
  it('is 12-hour in English and 24-hour in Russian and Uzbek', () => {
    expect(timeOfDay(at(9, 5), 'en')).toMatch(/^09:05\sAM$/);
    expect(timeOfDay(at(14, 30), 'en')).toMatch(/^02:30\sPM$/);
    expect(timeOfDay(at(9, 5), 'ru')).toBe('09:05');
    expect(timeOfDay(at(14, 30), 'ru')).toBe('14:30');
    expect(timeOfDay(at(9, 5), 'uz')).toBe('09:05');
    expect(timeOfDay(at(14, 30), 'uz')).toBe('14:30');
  });

  it('defaults to the active language', () => {
    setActiveLanguage('ru');
    expect(getActiveLanguage()).toBe('ru');
    expect(timeOfDay(at(14, 30))).toBe('14:30');
  });
});

describe('dayTitle', () => {
  const sunday = '2026-11-15';

  it('says Today and Yesterday in each language', () => {
    expect(dayTitle('2026-11-17', noon17, 'en')).toBe('Today');
    expect(dayTitle('2026-11-17', noon17, 'ru')).toBe('Сегодня');
    expect(dayTitle('2026-11-17', noon17, 'uz')).toBe('Bugun');
    expect(dayTitle('2026-11-16', noon17, 'en')).toBe('Yesterday');
    expect(dayTitle('2026-11-16', noon17, 'ru')).toBe('Вчера');
    expect(dayTitle('2026-11-16', noon17, 'uz')).toBe('Kecha');
  });

  it('names older days with weekday, day and month, starting with a capital', () => {
    expect(dayTitle(sunday, noon17, 'en')).toBe('Sunday, November 15');
    expect(dayTitle(sunday, noon17, 'ru')).toBe('Воскресенье, 15 ноября');
    const uz = dayTitle(sunday, noon17, 'uz');
    expect(uz).toMatch(/^Yakshanba/);
    expect(uz).toMatch(/15/);
    expect(uz).toMatch(/noyabr/i);
  });

  it('defaults to the active language', () => {
    setActiveLanguage('ru');
    expect(dayTitle('2026-11-17', noon17)).toBe('Сегодня');
  });
});

describe('shortDayLabel (chart axis)', () => {
  it('is a short date in each language', () => {
    expect(shortDayLabel('2026-11-15', 'en')).toBe('Nov 15');
    expect(shortDayLabel('2026-11-15', 'ru')).toMatch(/^15 нояб/);
    expect(shortDayLabel('2026-11-15', 'uz')).toMatch(/15.*noy/i);
  });
});

describe('when Intl has no data for the language', () => {
  // The engine answers with the device language instead of Uzbek (what older engines do).
  const fallsBackToEnglish = () => {
    const real = Intl.DateTimeFormat;
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (_locale?: string | string[], options?: Intl.DateTimeFormatOptions) {
      return new real('en-US', options);
    } as unknown as typeof Intl.DateTimeFormat);
  };
  const throwsOnConstruct = () => {
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function () {
      throw new RangeError('Incorrect locale information provided');
    } as unknown as typeof Intl.DateTimeFormat);
  };

  it.each([fallsBackToEnglish, throwsOnConstruct])('Uzbek dates and times still come out in Uzbek and never throw', (setup) => {
    setup();
    expect(timeOfDay(at(9, 5), 'uz')).toBe('09:05');
    expect(shortDayLabel('2026-11-15', 'uz')).toBe('15-noy');
    expect(dayTitle('2026-11-15', noon17, 'uz')).toBe('Yakshanba, 15-noyabr');
    expect(dayTitle('2026-11-17', noon17, 'uz')).toBe('Bugun');
  });

  it('English and Russian degrade to something readable instead of throwing', () => {
    throwsOnConstruct();
    expect(() => timeOfDay(at(9, 5), 'ru')).not.toThrow();
    expect(() => shortDayLabel('2026-11-15', 'en')).not.toThrow();
    expect(() => dayTitle('2026-11-15', noon17, 'ru')).not.toThrow();
    expect(dayTitle('2026-11-15', noon17, 'ru')).toBeTruthy();
  });
});

describe('assessBreakHealth in each language', () => {
  const totals = (taken: number, skipped: number): PeriodTotals => ({
    focusMinutes: 0, focusSessions: 0, interruptedFocus: 0, shortBreaks: taken, longBreaks: 0, skippedBreaks: skipped, breakMinutes: 0,
  });
  const cases: Array<[string, PeriodTotals, number]> = [
    ['none', totals(0, 0), 0],
    ['great', totals(5, 0), 0],
    ['mostly', totals(19, 1), 0],
    ['warn', totals(8, 2), 0],
    ['alert', totals(3, 5), 0],
    ['alert by today', totals(40, 3), 3],
  ];

  it.each(['en', 'ru', 'uz'] as Lang[])('%s: every branch has real text (no missing keys)', (lang) => {
    for (const [name, t, today] of cases) {
      const h = assessBreakHealth(t, today, (k, v) => translate(lang, k, v));
      expect(h.title, name).not.toMatch(/insights\./);
      expect(h.message, name).not.toMatch(/insights\./);
      expect(h.title.trim(), name).not.toBe('');
      expect(h.message.trim(), name).not.toBe('');
      expect(`${h.title} ${h.message}`, name).not.toMatch(/[{}]/);
    }
  });

  it('keeps the English wording of the default translator', () => {
    expect(assessBreakHealth(totals(8, 2)).title).toBe('2 of 10 breaks skipped (20%)');
    expect(assessBreakHealth(totals(1, 0)).message).toBe('You took all 1 break. Your eyes and posture thank you.');
    expect(assessBreakHealth(totals(5, 0)).message).toBe('You took all 5 breaks. Your eyes and posture thank you.');
    expect(assessBreakHealth(totals(19, 1)).message).toBe('1 skipped of 20 breaks (5%). Keep it up.');
  });

  it('puts the numbers into the Russian and Uzbek text', () => {
    const ru = assessBreakHealth(totals(8, 2), 0, (k, v) => translate('ru', k, v));
    expect(ru.title).toBe('Пропущено перерывов: 2 из 10 (20%)');
    const uz = assessBreakHealth(totals(8, 2), 0, (k, v) => translate('uz', k, v));
    expect(uz.title).toBe('10 ta tanaffusdan 2 tasi oʻtkazib yuborildi (20%)');
    expect(assessBreakHealth(totals(3, 5), 0, (k, v) => translate('ru', k, v)).message).toContain('«Строгий перерыв»');
  });

  it('follows the active language when no translator is passed', () => {
    setActiveLanguage('ru');
    expect(assessBreakHealth(totals(8, 2)).title).toBe('Пропущено перерывов: 2 из 10 (20%)');
  });
});
