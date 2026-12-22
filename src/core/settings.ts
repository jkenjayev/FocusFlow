import { LANGUAGE_SETTINGS, type LanguageSetting } from '../i18n';
import {
  AMBIENCES,
  SIGNAL_SOUNDS,
  THEMES,
  type Ambience,
  type Appearance,
  type IslandMode,
  type MenuBarClick,
  type QuoteMode,
  type DeviceSettings,
  type SignalSoundId,
  type Settings,
  type SharedSettings,
  type ThemeId,
} from './types';

export const DEFAULT_SHARED: SharedSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  focusSessionsBeforeLongBreak: 4,
  autoStartBreaks: true,
  autoStartFocus: false,
  dailyGoalSessions: 8,
  syncOnChange: true,
  syncIntervalMinutes: 60,
  language: 'system',
};

export const DEFAULT_DEVICE: DeviceSettings = {
  dndDuringFocus: false, // needs a Shortcuts shortcut, so opt-in
  dndShortcutOn: 'FocusFlow Focus On',
  dndShortcutOff: 'FocusFlow Focus Off',
  muteAudioDuringFocus: false,
  pauseMusicDuringFocus: true,
  blockedApps: [],
  blockedAppsAction: 'hide',
  breakOverlayEnabled: true,
  breakMode: 'flexible',
  showTimerInMenuBar: true,
  soundEnabled: true,
  signalVolume: 70,
  focusEndSound: 'Hero',
  breakEndSound: 'Submarine',
  voiceAnnouncements: false,
  theme: 'aurora',
  appearance: 'system',
  islandMode: 'notch',
  quotesAfterBreak: 'screen',
  focusMusicEnabled: false,
  focusMusicUrl: '',
  focusMusicVolume: 40,
  bgSoundsDuringFocus: false,
  bgSoundsShortcutOn: 'FocusFlow Sounds On',
  bgSoundsShortcutOff: 'FocusFlow Sounds Off',
  faceDownFocus: true,
  ambience: 'off',
  ambienceVolume: 50,
  menuBarClick: 'popover',
  calendarEnabled: false,
  calendarLogEnabled: true,
  calendarLogId: '',
  calendarReadIds: [],
  calendarShowNext: true,
  calendarWarnMinutes: 10,
  showInDock: false,
  hideMenuBarIconWithNotch: false,
  obsidianEnabled: false,
  obsidianVaultPath: '',
  obsidianFolder: 'FocusFlow',
};

export const DEFAULT_SETTINGS: Settings = { ...DEFAULT_SHARED, ...DEFAULT_DEVICE };

/** Allowed sync periods offered in the UI (minutes). 0 = manual only. */
export const SYNC_INTERVAL_CHOICES: ReadonlyArray<{ minutes: number; label: string }> = [
  { minutes: 0, label: 'Manual only' },
  { minutes: 15, label: 'Every 15 minutes' },
  { minutes: 60, label: 'Every hour' },
  { minutes: 1440, label: 'Once a day' },
  { minutes: 10080, label: 'Once a week' },
];

interface Range {
  min: number;
  max: number;
}

export const LIMITS = {
  focusMinutes: { min: 1, max: 180 },
  shortBreakMinutes: { min: 1, max: 60 },
  longBreakMinutes: { min: 1, max: 120 },
  focusSessionsBeforeLongBreak: { min: 1, max: 12 },
  dailyGoalSessions: { min: 1, max: 24 },
  syncIntervalMinutes: { min: 0, max: 43200 },
  signalVolume: { min: 0, max: 100 },
  calendarWarnMinutes: { min: 0, max: 60 },
} as const satisfies Record<string, Range>;

function clampInt(value: unknown, range: Range, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(range.max, Math.max(range.min, Math.round(n)));
}

/** An EventKit calendar id: one printable line, bounded. Anything else becomes ''. */
function calendarId(value: unknown): string {
  if (typeof value !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const v = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return v.length > 0 && v.length <= 200 ? v : '';
}

function calendarIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const v of value) {
    const id = calendarId(v);
    if (id && !out.includes(id)) out.push(id);
    if (out.length >= 30) break;
  }
  return out;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** A folder path typed or chosen by the user: one line, no control characters. */
function pathStr(value: unknown): string {
  // eslint-disable-next-line no-control-regex
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 500) : '';
}

/** A single folder name inside the vault: letters, digits, space, dot, dash, underscore. */
export function folderName(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const v = value.trim();
  return /^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,59}$/u.test(v) && !v.includes('..') ? v : fallback;
}

function str(value: unknown, fallback: string, maxLen = 120): string {
  if (typeof value !== 'string') return fallback;
  // A single line, no control characters: these go to `shortcuts run <name>`.
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

/** Validates untrusted input (disk, Notion) and fills gaps with defaults. */
export function sanitizeShared(input: unknown): SharedSettings {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const d = DEFAULT_SHARED;
  return {
    focusMinutes: clampInt(raw.focusMinutes, LIMITS.focusMinutes, d.focusMinutes),
    shortBreakMinutes: clampInt(raw.shortBreakMinutes, LIMITS.shortBreakMinutes, d.shortBreakMinutes),
    longBreakMinutes: clampInt(raw.longBreakMinutes, LIMITS.longBreakMinutes, d.longBreakMinutes),
    focusSessionsBeforeLongBreak: clampInt(
      raw.focusSessionsBeforeLongBreak,
      LIMITS.focusSessionsBeforeLongBreak,
      d.focusSessionsBeforeLongBreak,
    ),
    autoStartBreaks: bool(raw.autoStartBreaks, d.autoStartBreaks),
    autoStartFocus: bool(raw.autoStartFocus, d.autoStartFocus),
    dailyGoalSessions: clampInt(raw.dailyGoalSessions, LIMITS.dailyGoalSessions, d.dailyGoalSessions),
    syncOnChange: bool(raw.syncOnChange, d.syncOnChange),
    syncIntervalMinutes: clampInt(raw.syncIntervalMinutes, LIMITS.syncIntervalMinutes, d.syncIntervalMinutes),
    language: oneOf<LanguageSetting>(raw.language, LANGUAGE_SETTINGS, d.language),
  };
}

export function sanitizeDevice(input: unknown): DeviceSettings {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const d = DEFAULT_DEVICE;
  const apps = Array.isArray(raw.blockedApps)
    ? [...new Set(raw.blockedApps.map((a) => str(a, '', 80)).filter((a) => a.length > 0))].slice(0, 50)
    : d.blockedApps;
  return {
    dndDuringFocus: bool(raw.dndDuringFocus, d.dndDuringFocus),
    dndShortcutOn: str(raw.dndShortcutOn, d.dndShortcutOn),
    dndShortcutOff: str(raw.dndShortcutOff, d.dndShortcutOff),
    muteAudioDuringFocus: bool(raw.muteAudioDuringFocus, d.muteAudioDuringFocus),
    pauseMusicDuringFocus: bool(raw.pauseMusicDuringFocus, d.pauseMusicDuringFocus),
    blockedApps: apps,
    blockedAppsAction: raw.blockedAppsAction === 'quit' ? 'quit' : 'hide',
    breakOverlayEnabled: bool(raw.breakOverlayEnabled, d.breakOverlayEnabled),
    // Older files had `breakOverlayAllowSkip: false` for "strict": keep that intent.
    breakMode:
      raw.breakMode === 'firm' || (raw.breakMode === undefined && raw.breakOverlayAllowSkip === false)
        ? 'firm'
        : 'flexible',
    showTimerInMenuBar: bool(raw.showTimerInMenuBar, d.showTimerInMenuBar),
    soundEnabled: bool(raw.soundEnabled, d.soundEnabled),
    signalVolume: clampInt(raw.signalVolume, LIMITS.signalVolume, d.signalVolume),
    focusEndSound: oneOf<SignalSoundId>(raw.focusEndSound, SIGNAL_SOUNDS, d.focusEndSound),
    breakEndSound: oneOf<SignalSoundId>(raw.breakEndSound, SIGNAL_SOUNDS, d.breakEndSound),
    voiceAnnouncements: bool(raw.voiceAnnouncements, d.voiceAnnouncements),
    theme: oneOf<ThemeId>(raw.theme, THEMES, d.theme),
    appearance: oneOf<Appearance>(raw.appearance, ['system', 'light', 'dark'], d.appearance),
    islandMode: oneOf<IslandMode>(raw.islandMode, ['off', 'notch', 'always'], d.islandMode),
    focusMusicEnabled: bool(raw.focusMusicEnabled, d.focusMusicEnabled),
    focusMusicUrl: pathStr(raw.focusMusicUrl).slice(0, 300),
    focusMusicVolume: clampInt(raw.focusMusicVolume, LIMITS.signalVolume, d.focusMusicVolume),
    bgSoundsDuringFocus: bool(raw.bgSoundsDuringFocus, d.bgSoundsDuringFocus),
    bgSoundsShortcutOn: str(raw.bgSoundsShortcutOn, d.bgSoundsShortcutOn),
    bgSoundsShortcutOff: str(raw.bgSoundsShortcutOff, d.bgSoundsShortcutOff),
    faceDownFocus: bool(raw.faceDownFocus, d.faceDownFocus),
    ambience: oneOf<Ambience>(raw.ambience, AMBIENCES, d.ambience),
    ambienceVolume: clampInt(raw.ambienceVolume, LIMITS.signalVolume, d.ambienceVolume),
    menuBarClick: oneOf<MenuBarClick>(raw.menuBarClick, ['popover', 'quick'], d.menuBarClick),
    calendarEnabled: bool(raw.calendarEnabled, d.calendarEnabled),
    calendarLogEnabled: bool(raw.calendarLogEnabled, d.calendarLogEnabled),
    calendarLogId: calendarId(raw.calendarLogId),
    calendarReadIds: calendarIds(raw.calendarReadIds),
    calendarShowNext: bool(raw.calendarShowNext, d.calendarShowNext),
    calendarWarnMinutes: clampInt(raw.calendarWarnMinutes, LIMITS.calendarWarnMinutes, d.calendarWarnMinutes),
    quotesAfterBreak: oneOf<QuoteMode>(raw.quotesAfterBreak, ['off', 'card', 'screen'], d.quotesAfterBreak),
    showInDock: bool(raw.showInDock, d.showInDock),
    hideMenuBarIconWithNotch: bool(raw.hideMenuBarIconWithNotch, d.hideMenuBarIconWithNotch),
    obsidianEnabled: bool(raw.obsidianEnabled, d.obsidianEnabled),
    obsidianVaultPath: pathStr(raw.obsidianVaultPath),
    obsidianFolder: folderName(raw.obsidianFolder, d.obsidianFolder),
  };
}

export function sanitizeSettings(input: unknown): Settings {
  return { ...sanitizeShared(input), ...sanitizeDevice(input) };
}

const SHARED_KEYS = Object.keys(DEFAULT_SHARED) as Array<keyof SharedSettings>;

/** Picks only the keys that are allowed to leave this device. */
export function extractShared(settings: Settings): SharedSettings {
  const out = {} as Record<string, unknown>;
  for (const k of SHARED_KEYS) out[k] = settings[k];
  return out as unknown as SharedSettings;
}
