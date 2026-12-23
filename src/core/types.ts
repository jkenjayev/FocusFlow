/** Kinds of timer phases. */
export type PhaseKind = 'focus' | 'shortBreak' | 'longBreak';

export const PHASE_LABEL: Record<PhaseKind, string> = {
  focus: 'Focus',
  shortBreak: 'Short break',
  longBreak: 'Long break',
};

/**
 * Settings that follow the user to every device (synced through Notion).
 * Nothing about the rhythm is hard-coded: every value below is user-editable.
 */
import type { LanguageSetting } from '../i18n';

export interface SharedSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  /** Number of focus sessions in one cycle; the last one is followed by the long break. */
  focusSessionsBeforeLongBreak: number;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  dailyGoalSessions: number;
  /** Push to Notion right after every finished session. */
  syncOnChange: boolean;
  /** Background sync period in minutes. 0 = manual only. e.g. 60, 1440 (day), 10080 (week). */
  syncIntervalMinutes: number;
  /** App language: 'system' follows the device. Shared, so it travels through Notion and Obsidian. */
  language: LanguageSetting;
}

export type BlockedAppsAction = 'hide' | 'quit';

/** Flexible: breaks can be skipped (and are counted). Firm: no skipping, the skip button does not exist. */
export type BreakMode = 'flexible' | 'firm';

/** macOS system sounds (/System/Library/Sounds) plus 'none'. */
export const SIGNAL_SOUNDS = [
  'none', 'Hero', 'Glass', 'Submarine', 'Ping', 'Funk', 'Blow', 'Bottle',
  'Frog', 'Morse', 'Pop', 'Purr', 'Sosumi', 'Tink', 'Basso',
] as const;
export type SignalSoundId = (typeof SIGNAL_SOUNDS)[number];

export const THEMES = ['aurora', 'ocean', 'forest', 'sunset', 'rose', 'graphite'] as const;
export type ThemeId = (typeof THEMES)[number];
export type Appearance = 'system' | 'light' | 'dark';

/** Notch island: off, only on Macs with a notch (M-series MacBooks), or always (floating pill elsewhere). */
export type IslandMode = 'off' | 'notch' | 'always';

/**
 * What a click on the menu-bar timer does. popover (default): one finger opens the screen and resumes a
 * paused timer, the classic menu stays on right-click. quick: one finger starts/resumes/pauses, two fingers
 * (secondary click) open the screen.
 */
export type MenuBarClick = 'quick' | 'popover';

/** After a break: nothing, a quote card in the app and popover, or also a full-screen quote on every display. */
export type QuoteMode = 'off' | 'card' | 'screen';

/** Steady sound made on the device while you focus (phones). */
export const AMBIENCES = ['off', 'rain', 'brown', 'white'] as const;
export type Ambience = (typeof AMBIENCES)[number];

/** Settings that only make sense on one machine (OS specific), never synced. */
export interface DeviceSettings {
  dndDuringFocus: boolean;
  dndShortcutOn: string;
  dndShortcutOff: string;
  muteAudioDuringFocus: boolean;
  pauseMusicDuringFocus: boolean;
  blockedApps: string[];
  blockedAppsAction: BlockedAppsAction;
  breakOverlayEnabled: boolean;
  breakMode: BreakMode;
  showTimerInMenuBar: boolean;
  /** Master switch for end-of-phase signals. */
  soundEnabled: boolean;
  /** 0..100. 0 means silent. */
  signalVolume: number;
  /** Plays when focus time is up (a break begins). */
  focusEndSound: SignalSoundId;
  /** Plays when break time is up (focus is next). Deliberately different by default. */
  breakEndSound: SignalSoundId;
  voiceAnnouncements: boolean;
  theme: ThemeId;
  appearance: Appearance;
  islandMode: IslandMode;
  /** Obsidian vault sync (device specific: the path only exists on this machine). */
  quotesAfterBreak: QuoteMode;
  /** Play a YouTube video/playlist quietly while you focus (desktop). */
  focusMusicEnabled: boolean;
  focusMusicUrl: string;
  /** 0..100 */
  focusMusicVolume: number;
  /** macOS Hearing > Background Sounds on during focus, via two Shortcuts. */
  bgSoundsDuringFocus: boolean;
  bgSoundsShortcutOn: string;
  bgSoundsShortcutOff: string;
  /** Phones: lay the phone face down to start a focus block, pick it up to pause. */
  faceDownFocus: boolean;
  ambience: Ambience;
  /** 0..100 */
  ambienceVolume: number;
  menuBarClick: MenuBarClick;
  /** macOS Calendar (iCloud, Google, Exchange... whatever the Mac has): show the next event and log focus blocks. */
  calendarEnabled: boolean;
  /** Write each finished focus block as an event into `calendarLogId`. */
  calendarLogEnabled: boolean;
  /** EventKit calendar id to log into; '' = none chosen yet. */
  calendarLogId: string;
  /** Calendars the "next event" comes from; empty = all of them. */
  calendarReadIds: string[];
  calendarShowNext: boolean;
  /** Highlight the next event this many minutes ahead (0 = never). */
  calendarWarnMinutes: number;
  /** false (default): runs in the menu bar only, no Dock icon. */
  showInDock: boolean;
  /** Hide the menu-bar icon while the notch island is showing (the island has a Settings button). */
  hideMenuBarIconWithNotch: boolean;
  obsidianEnabled: boolean;
  obsidianVaultPath: string;
  /** Folder inside the vault that FocusFlow owns. */
  obsidianFolder: string;
}

export type Settings = SharedSettings & DeviceSettings;

/** One finished (or interrupted) timer phase. Immutable once written, except `deleted`. */
export interface SessionRecord {
  /** Client generated UUID: the idempotency key used for Notion. */
  id: string;
  kind: PhaseKind;
  startedAt: number; // epoch ms
  endedAt: number; // epoch ms
  plannedSeconds: number;
  actualSeconds: number;
  /** true = ran to the end; false = skipped / reset early. */
  completed: boolean;
  deviceId: string;
  deleted: boolean;
  /** What the whole cycle is about, e.g. "Focus on grammar". Optional. */
  cycleGoal?: string;
  /** Title of this block, e.g. "Dynamic programming: slow practice". Optional. */
  blockGoal?: string;
  /** Last local modification, epoch ms (used for last-write-wins merge). */
  updatedAt: number;
}

export interface Profile {
  title: string;
  deviceId: string;
  notionPageUrl: string;
  notionPageId: string;
  sessionsDbId: string;
  settingsDbId: string;
  createdAt: number;
}
