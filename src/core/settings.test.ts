import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  extractShared,
  LIMITS,
  sanitizeDevice,
  sanitizeSettings,
  sanitizeShared,
} from './settings';

describe('sanitizeShared', () => {
  it('returns defaults for garbage input', () => {
    expect(sanitizeShared(null)).toEqual(sanitizeShared({}));
    expect(sanitizeShared('x').focusMinutes).toBe(25);
  });

  it('keeps valid user values (nothing is hard-coded)', () => {
    const s = sanitizeShared({ focusMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 30, focusSessionsBeforeLongBreak: 3 });
    expect([s.focusMinutes, s.shortBreakMinutes, s.longBreakMinutes, s.focusSessionsBeforeLongBreak]).toEqual([50, 10, 30, 3]);
  });

  it('clamps out-of-range values and rounds decimals', () => {
    const s = sanitizeShared({ focusMinutes: 9999, shortBreakMinutes: -4, longBreakMinutes: 14.6, dailyGoalSessions: 0 });
    expect(s.focusMinutes).toBe(LIMITS.focusMinutes.max);
    expect(s.shortBreakMinutes).toBe(LIMITS.shortBreakMinutes.min);
    expect(s.longBreakMinutes).toBe(15);
    expect(s.dailyGoalSessions).toBe(1);
  });

  it('rejects NaN, strings and non-booleans safely', () => {
    const s = sanitizeShared({ focusMinutes: 'abc', autoStartBreaks: 'yes', syncIntervalMinutes: NaN });
    expect(s.focusMinutes).toBe(25);
    expect(s.autoStartBreaks).toBe(true);
    expect(s.syncIntervalMinutes).toBe(60);
  });

  it('accepts numeric strings (values coming back from Notion)', () => {
    expect(sanitizeShared({ focusMinutes: '40' }).focusMinutes).toBe(40);
  });
});

describe('sanitizeDevice', () => {
  it('strips control characters and caps names used for shortcuts', () => {
    const d = sanitizeDevice({ dndShortcutOn: 'My\nShortcut\u0000' });
    expect(d.dndShortcutOn).toBe('MyShortcut');
  });

  it('falls back when shortcut name is empty', () => {
    expect(sanitizeDevice({ dndShortcutOff: '   ' }).dndShortcutOff).toBe(DEFAULT_SETTINGS.dndShortcutOff);
  });

  it('de-duplicates and cleans blocked apps', () => {
    const d = sanitizeDevice({ blockedApps: ['Telegram', 'Telegram', '  ', 42, 'Slack'] });
    expect(d.blockedApps).toEqual(['Telegram', 'Slack']);
  });

  it('only allows hide or quit', () => {
    expect(sanitizeDevice({ blockedAppsAction: 'rm -rf' }).blockedAppsAction).toBe('hide');
    expect(sanitizeDevice({ blockedAppsAction: 'quit' }).blockedAppsAction).toBe('quit');
  });
});

describe('extractShared', () => {
  it('never leaks device-only settings to the synced payload', () => {
    const shared = extractShared({ ...DEFAULT_SETTINGS, blockedApps: ['Telegram'] });
    expect(shared).not.toHaveProperty('blockedApps');
    expect(shared).not.toHaveProperty('dndShortcutOn');
    expect(shared).toHaveProperty('focusMinutes', 25);
  });

  it('round-trips through sanitizeSettings', () => {
    expect(sanitizeSettings(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('break mode, signals, themes and island settings', () => {
  it('defaults: flexible breaks, distinct focus-end and break-end sounds, notch island', () => {
    const d = sanitizeDevice({});
    expect(d.breakMode).toBe('flexible');
    expect(d.focusEndSound).not.toBe(d.breakEndSound);
    expect(d.signalVolume).toBe(70);
    expect(d.islandMode).toBe('notch');
    expect(d.hideMenuBarIconWithNotch).toBe(false);
    expect(d.theme).toBe('aurora');
    expect(d.appearance).toBe('system');
  });

  it('accepts firm mode and migrates the old "no skip" flag', () => {
    expect(sanitizeDevice({ breakMode: 'firm' }).breakMode).toBe('firm');
    expect(sanitizeDevice({ breakOverlayAllowSkip: false }).breakMode).toBe('firm');
    expect(sanitizeDevice({ breakOverlayAllowSkip: true }).breakMode).toBe('flexible');
    expect(sanitizeDevice({ breakMode: 'flexible', breakOverlayAllowSkip: false }).breakMode).toBe('flexible');
    expect(sanitizeDevice({ breakMode: 'strict' }).breakMode).toBe('flexible');
  });

  it('clamps the volume and only accepts known sounds', () => {
    expect(sanitizeDevice({ signalVolume: 500 }).signalVolume).toBe(100);
    expect(sanitizeDevice({ signalVolume: -5 }).signalVolume).toBe(0);
    expect(sanitizeDevice({ signalVolume: 0 }).signalVolume).toBe(0);
    expect(sanitizeDevice({ focusEndSound: 'Glass' }).focusEndSound).toBe('Glass');
    expect(sanitizeDevice({ focusEndSound: '../../evil' }).focusEndSound).toBe('Hero');
    expect(sanitizeDevice({ breakEndSound: 'none' }).breakEndSound).toBe('none');
  });

  it('only accepts known themes, appearances and island modes', () => {
    expect(sanitizeDevice({ theme: 'ocean', appearance: 'dark', islandMode: 'always' })).toMatchObject({ theme: 'ocean', appearance: 'dark', islandMode: 'always' });
    expect(sanitizeDevice({ theme: 'neon', appearance: 'blue', islandMode: 'x' })).toMatchObject({ theme: 'aurora', appearance: 'system', islandMode: 'notch' });
  });

  it('keeps every new setting local: none of them is synced to Notion', () => {
    const shared = extractShared(DEFAULT_SETTINGS);
    for (const k of ['breakMode', 'soundEnabled', 'signalVolume', 'focusEndSound', 'breakEndSound', 'voiceAnnouncements', 'theme', 'appearance', 'islandMode']) {
      expect(shared).not.toHaveProperty(k);
    }
  });
});

describe('quotes, dock and Obsidian settings', () => {
  it('defaults: full-screen quote after breaks, no Dock icon, Obsidian off', () => {
    const d = sanitizeDevice({});
    expect(d).toMatchObject({ quotesAfterBreak: 'screen', showInDock: false, obsidianEnabled: false, obsidianVaultPath: '', obsidianFolder: 'FocusFlow' });
  });

  it('only accepts known quote modes', () => {
    expect(sanitizeDevice({ quotesAfterBreak: 'card' }).quotesAfterBreak).toBe('card');
    expect(sanitizeDevice({ quotesAfterBreak: 'off' }).quotesAfterBreak).toBe('off');
    expect(sanitizeDevice({ quotesAfterBreak: 'always' }).quotesAfterBreak).toBe('screen');
  });

  it('accepts Obsidian settings and cleans the vault path', () => {
    const d = sanitizeDevice({ obsidianEnabled: true, obsidianVaultPath: '  /Users/me/My Vault\n ', obsidianFolder: 'Focus Notes' });
    expect(d).toMatchObject({ obsidianEnabled: true, obsidianVaultPath: '/Users/me/My Vault', obsidianFolder: 'Focus Notes' });
    expect(sanitizeDevice({ obsidianVaultPath: 'x'.repeat(900) }).obsidianVaultPath).toHaveLength(500);
  });

  it('the vault folder name is a single safe segment', () => {
    for (const bad of ['../x', 'a/b', '.hidden', '', '  ', 'a..b', 'x'.repeat(80), 'a:b', 'a\\b']) {
      expect(sanitizeDevice({ obsidianFolder: bad }).obsidianFolder, bad).toBe('FocusFlow');
    }
    for (const ok of ['FocusFlow', 'Focus Notes', 'Фокус', 'work_2026-notes', 'v1.2']) {
      expect(sanitizeDevice({ obsidianFolder: ok }).obsidianFolder).toBe(ok);
    }
  });

  it('none of them is synced to Notion', () => {
    const shared = extractShared(DEFAULT_SETTINGS);
    for (const k of ['quotesAfterBreak', 'showInDock', 'obsidianEnabled', 'obsidianVaultPath', 'obsidianFolder']) expect(shared).not.toHaveProperty(k);
  });
});

describe('menu-bar click setting', () => {
  it('defaults to: a click opens the screen (and resumes a paused timer)', () => {
    expect(sanitizeDevice({}).menuBarClick).toBe('popover');
  });
  it('only accepts the two known modes and stays local', () => {
    expect(sanitizeDevice({ menuBarClick: 'quick' }).menuBarClick).toBe('quick');
    expect(sanitizeDevice({ menuBarClick: 'double' }).menuBarClick).toBe('popover');
    expect(extractShared(DEFAULT_SETTINGS)).not.toHaveProperty('menuBarClick');
  });
});

describe('focus audio settings (YouTube + macOS Background Sounds)', () => {
  it('defaults: both off, quiet volume, shortcut names ready', () => {
    expect(sanitizeDevice({})).toMatchObject({
      focusMusicEnabled: false, focusMusicUrl: '', focusMusicVolume: 40,
      bgSoundsDuringFocus: false, bgSoundsShortcutOn: 'FocusFlow Sounds On', bgSoundsShortcutOff: 'FocusFlow Sounds Off',
    });
  });
  it('keeps a valid link and volume, clamps the volume, trims and caps the link', () => {
    expect(sanitizeDevice({ focusMusicEnabled: true, focusMusicUrl: '  https://youtu.be/dQw4w9WgXcQ \n', focusMusicVolume: 25 })).toMatchObject({ focusMusicEnabled: true, focusMusicUrl: 'https://youtu.be/dQw4w9WgXcQ', focusMusicVolume: 25 });
    expect(sanitizeDevice({ focusMusicVolume: 900 }).focusMusicVolume).toBe(100);
    expect(sanitizeDevice({ focusMusicVolume: -1 }).focusMusicVolume).toBe(0);
    expect(sanitizeDevice({ focusMusicUrl: 'x'.repeat(900) }).focusMusicUrl).toHaveLength(300);
  });
  it('shortcut names cannot be option-like or contain control characters', () => {
    expect(sanitizeDevice({ bgSoundsShortcutOn: 'A\nB' }).bgSoundsShortcutOn).toBe('AB');
    expect(sanitizeDevice({ bgSoundsShortcutOff: '  ' }).bgSoundsShortcutOff).toBe('FocusFlow Sounds Off');
  });
  it('all of it stays on this device', () => {
    const shared = extractShared(DEFAULT_SETTINGS);
    for (const k of ['focusMusicEnabled', 'focusMusicUrl', 'focusMusicVolume', 'bgSoundsDuringFocus', 'bgSoundsShortcutOn', 'bgSoundsShortcutOff']) expect(shared).not.toHaveProperty(k);
  });
});

describe('calendar settings', () => {
  it('are off by default, with logging ready once a calendar is chosen', () => {
    expect(sanitizeDevice({})).toMatchObject({ calendarEnabled: false, calendarLogEnabled: true, calendarLogId: '', calendarReadIds: [], calendarShowNext: true, calendarWarnMinutes: 10 });
  });

  it('keep valid values', () => {
    const d = sanitizeDevice({ calendarEnabled: true, calendarLogId: 'ABC:123', calendarReadIds: ['a', 'b'], calendarWarnMinutes: 30, calendarShowNext: false, calendarLogEnabled: false });
    expect(d).toMatchObject({ calendarEnabled: true, calendarLogId: 'ABC:123', calendarReadIds: ['a', 'b'], calendarWarnMinutes: 30, calendarShowNext: false, calendarLogEnabled: false });
  });

  it('reject bad ids: control characters, too long, wrong types, duplicates', () => {
    expect(sanitizeDevice({ calendarLogId: 'a\nb' }).calendarLogId).toBe('ab');
    expect(sanitizeDevice({ calendarLogId: 'x'.repeat(201) }).calendarLogId).toBe('');
    expect(sanitizeDevice({ calendarLogId: 42 }).calendarLogId).toBe('');
    expect(sanitizeDevice({ calendarReadIds: 'nope' }).calendarReadIds).toEqual([]);
    expect(sanitizeDevice({ calendarReadIds: ['a', 'a', '', 5, 'b'] }).calendarReadIds).toEqual(['a', 'b']);
    expect(sanitizeDevice({ calendarReadIds: Array.from({ length: 50 }, (_, i) => `c${i}`) }).calendarReadIds).toHaveLength(30);
  });

  it('clamp the warning minutes', () => {
    expect(sanitizeDevice({ calendarWarnMinutes: -5 }).calendarWarnMinutes).toBe(0);
    expect(sanitizeDevice({ calendarWarnMinutes: 500 }).calendarWarnMinutes).toBe(60);
    expect(sanitizeDevice({ calendarWarnMinutes: 'x' }).calendarWarnMinutes).toBe(10);
  });

  it('are never synced to Notion (calendar ids and titles stay on this Mac)', () => {
    const shared = extractShared(DEFAULT_SETTINGS);
    for (const k of ['calendarEnabled', 'calendarLogEnabled', 'calendarLogId', 'calendarReadIds', 'calendarShowNext', 'calendarWarnMinutes']) expect(shared).not.toHaveProperty(k);
  });
});

describe('language setting', () => {
  it('follows the device by default', () => {
    expect(DEFAULT_SETTINGS.language).toBe('system');
    expect(sanitizeShared({}).language).toBe('system');
  });

  it('accepts only the three languages or "system"', () => {
    for (const ok of ['system', 'en', 'ru', 'uz'] as const) expect(sanitizeShared({ language: ok }).language).toBe(ok);
    for (const bad of ['de', 'RU', '', 'ru ', null, 5, {}]) expect(sanitizeShared({ language: bad }).language, String(bad)).toBe('system');
  });

  it('is a shared setting: it leaves the device (Notion) and old data without it still loads', () => {
    expect(extractShared({ ...DEFAULT_SETTINGS, language: 'uz' })).toMatchObject({ language: 'uz' });
    expect(sanitizeShared({ focusMinutes: 30 }).language).toBe('system');
  });
});

describe('hideMenuBarIconWithNotch', () => {
  it('keeps a real boolean and falls back to off for anything else', () => {
    expect(sanitizeDevice({ hideMenuBarIconWithNotch: true }).hideMenuBarIconWithNotch).toBe(true);
    for (const bad of ['yes', 1, null, undefined]) {
      expect(sanitizeDevice({ hideMenuBarIconWithNotch: bad as never }).hideMenuBarIconWithNotch).toBe(false);
    }
  });
});
