import { describe, expect, it } from 'vitest';
import '../i18n/messages';
import { getActiveLanguage, setActiveLanguage } from '../i18n';
import { isLoggable, nextEvent, sessionEventTitle, untilLabel, upcomingNote } from './calendar';
import type { SessionRecord } from './types';

const MIN = 60_000;
const NOW = 1_700_000_000_000;
const ev = (title: string, startMin: number, lenMin: number, allDay = false) => ({ title, startsAt: NOW + startMin * MIN, endsAt: NOW + (startMin + lenMin) * MIN, allDay });

const rec = (over: Partial<SessionRecord> = {}): SessionRecord => ({
  id: 'a', kind: 'focus', startedAt: 0, endedAt: 1, plannedSeconds: 1500, actualSeconds: 1500, completed: true,
  deviceId: 'd', deleted: false, updatedAt: 0, ...over,
});

describe('isLoggable', () => {
  it('logs finished focus time only', () => {
    expect(isLoggable(rec())).toBe(true);
    expect(isLoggable(rec({ kind: 'shortBreak' }))).toBe(false);
    expect(isLoggable(rec({ kind: 'longBreak' }))).toBe(false);
    expect(isLoggable(rec({ deleted: true }))).toBe(false);
  });
  it('skips accidental starts under a minute but keeps a stopped-early block', () => {
    expect(isLoggable(rec({ actualSeconds: 59, completed: false }))).toBe(false);
    expect(isLoggable(rec({ actualSeconds: 60, completed: false }))).toBe(true);
  });
});

describe('sessionEventTitle', () => {
  it('uses the block goal and marks an early stop', () => {
    expect(sessionEventTitle({ blockGoal: 'Genitive case', completed: true })).toBe('Focus: Genitive case');
    expect(sessionEventTitle({ completed: true })).toBe('Focus');
    expect(sessionEventTitle({ blockGoal: 'Tenses', completed: false })).toBe('Focus: Tenses (stopped early)');
  });
});

describe('nextEvent', () => {
  it('picks the earliest timed event that has not ended', () => {
    const list = [ev('Later', 90, 30), ev('Standup', 20, 15), ev('Past', -60, 30)];
    expect(nextEvent(list, NOW)?.title).toBe('Standup');
  });
  it('ignores all-day events', () => {
    expect(nextEvent([ev('Holiday', -300, 1440, true)], NOW)).toBeNull();
    expect(nextEvent([ev('Holiday', -300, 1440, true), ev('Call', 5, 30)], NOW)?.title).toBe('Call');
  });
  it('counts an event that is on right now', () => {
    expect(nextEvent([ev('Workshop', -10, 60), ev('Later', 30, 30)], NOW)?.title).toBe('Workshop');
  });
  it('is null when nothing is left', () => {
    expect(nextEvent([], NOW)).toBeNull();
    expect(nextEvent([ev('Past', -60, 30)], NOW)).toBeNull();
  });
});

describe('upcomingNote', () => {
  const focusEnd = NOW + 25 * MIN;

  it('flags a conflict when the focus block would run into the event', () => {
    const n = upcomingNote([ev('Standup', 20, 15)], NOW, { focusEndsAt: focusEnd, warnMinutes: 10 });
    expect(n).toMatchObject({ title: 'Standup', minutes: 20, conflict: true, ongoing: false });
  });
  it('no conflict when the block ends before the event, or during a break', () => {
    expect(upcomingNote([ev('Call', 30, 15)], NOW, { focusEndsAt: focusEnd, warnMinutes: 10 })?.conflict).toBe(false);
    expect(upcomingNote([ev('Standup', 20, 15)], NOW, { focusEndsAt: null, warnMinutes: 10 })?.conflict).toBe(false);
  });
  it('an event starting exactly when focus ends is not a conflict', () => {
    expect(upcomingNote([ev('Call', 25, 15)], NOW, { focusEndsAt: focusEnd, warnMinutes: 10 })?.conflict).toBe(false);
  });
  it('rounds minutes up and marks "soon" inside the warning window', () => {
    const at = (m: number) => upcomingNote([{ title: 'X', startsAt: NOW + m, endsAt: NOW + m + 30 * MIN, allDay: false }], NOW, { focusEndsAt: null, warnMinutes: 10 });
    expect(at(30_000)?.minutes).toBe(1);
    expect(at(10 * MIN)).toMatchObject({ minutes: 10, soon: true });
    expect(at(10 * MIN + 1)).toMatchObject({ minutes: 11, soon: false });
  });
  it('warnMinutes 0 never warns ahead, but an ongoing event is always "soon"', () => {
    expect(upcomingNote([ev('X', 2, 30)], NOW, { focusEndsAt: null, warnMinutes: 0 })?.soon).toBe(false);
    expect(upcomingNote([ev('X', -2, 30)], NOW, { focusEndsAt: null, warnMinutes: 0 })).toMatchObject({ ongoing: true, minutes: 0, soon: true, conflict: false });
  });
  it('is null with no events', () => {
    expect(upcomingNote([], NOW, { focusEndsAt: null, warnMinutes: 10 })).toBeNull();
  });
});

describe('untilLabel', () => {
  it('reads naturally', () => {
    expect(untilLabel(0, true)).toBe('now');
    expect(untilLabel(0, false)).toBe('now');
    expect(untilLabel(1, false)).toBe('in 1 min');
    expect(untilLabel(59, false)).toBe('in 59 min');
    expect(untilLabel(60, false)).toBe('in 1 h');
    expect(untilLabel(65, false)).toBe('in 1 h 5 min');
  });
});

describe('untilLabel translations', () => {
  it('Russian: abbreviations, so plural forms never matter (1 / 2 / 5 мин)', () => {
    expect(untilLabel(0, true, 'ru')).toBe('сейчас');
    expect(untilLabel(1, false, 'ru')).toBe('через 1 мин');
    expect(untilLabel(2, false, 'ru')).toBe('через 2 мин');
    expect(untilLabel(5, false, 'ru')).toBe('через 5 мин');
    expect(untilLabel(21, false, 'ru')).toBe('через 21 мин');
    expect(untilLabel(60, false, 'ru')).toBe('через 1 ч');
    expect(untilLabel(65, false, 'ru')).toBe('через 1 ч 5 мин');
    expect(untilLabel(125, false, 'ru')).toBe('через 2 ч 5 мин');
  });

  it('Uzbek: the time comes first, then "keyin"', () => {
    expect(untilLabel(0, false, 'uz')).toBe('hozir');
    expect(untilLabel(1, false, 'uz')).toBe('1 daqiqadan keyin');
    expect(untilLabel(12, false, 'uz')).toBe('12 daqiqadan keyin');
    expect(untilLabel(60, false, 'uz')).toBe('1 soatdan keyin');
    expect(untilLabel(65, false, 'uz')).toBe('1 soat 5 daqiqadan keyin');
  });

  it('English stays as before when asked for explicitly', () => {
    expect(untilLabel(65, false, 'en')).toBe('in 1 h 5 min');
  });

  it('follows the active language when none is given', () => {
    const before = getActiveLanguage();
    try {
      setActiveLanguage('ru');
      expect(untilLabel(12, false)).toBe('через 12 мин');
      setActiveLanguage('uz');
      expect(untilLabel(12, false)).toBe('12 daqiqadan keyin');
    } finally {
      setActiveLanguage(before);
    }
  });
});
