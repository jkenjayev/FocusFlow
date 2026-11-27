import type { DeviceSettings, IslandMode, PhaseKind, SignalSoundId, ThemeId } from '../core/types';

/** OS features, behind interfaces so logic is testable and other platforms can plug in later. */
export interface FocusPort {
  dndEnable(onShortcut: string, offShortcut: string): Promise<void>;
  dndDisable(): Promise<void>;
  audioSilence(): Promise<void>;
  audioRestore(): Promise<void>;
  mediaPause(): Promise<string[]>;
  appsHide(names: string[], quit: boolean): Promise<number>;
  appsRunning(): Promise<string[]>;
  shortcutsList(): Promise<string[]>;
}

export interface OverlayRequest {
  /** A break, or "quote": the full-screen quote shown right after a break. */
  kind: Exclude<PhaseKind, 'focus'> | 'quote';
  endsAt: number;
  allowSkip: boolean;
  nextLabel: string;
  theme: ThemeId;
  blockGoal?: string;
  cycleGoal?: string;
  quoteId?: string;
  liked?: boolean;
}

export interface OverlayPort {
  show(req: OverlayRequest): Promise<void>;
  hide(): Promise<void>;
}

export interface TrayPort {
  setTitle(title: string | null): Promise<void>;
  /** What a click on the menu-bar item does (see MenuBarClick). */
  setClickMode(mode: import('../core/types').MenuBarClick): Promise<void>;
}

/** What happened when the island was configured. */
export type IslandStatus = 'off' | 'notch' | 'float' | 'unavailable' | 'browser';

export interface IslandPort {
  configure(mode: IslandMode): Promise<IslandStatus>;
  update(state: import('../core/island').IslandState): Promise<void>;
}

/** App-level OS behaviour. */
export interface AppPort {
  /** false: menu-bar only (no Dock icon). */
  setDockVisible(visible: boolean): Promise<void>;
}

export interface NotifierPort {
  notify(title: string, body: string): Promise<void>;
  /**
   * Phones: ask the OS to post a notification at `at` (epoch ms) even if the app is in the
   * background, and keep an ongoing notice while the timer runs. No-ops on the desktop.
   */
  schedule(at: number, title: string, body: string): Promise<void>;
  /** Removes the scheduled alert and the ongoing notice (pause, skip, reset, phase over). */
  cancelScheduled(): Promise<void>;
}

export interface SoundPort {
  /** Plays a signal and resolves when it has finished. Volume 0..100; 0 plays nothing. */
  play(sound: SignalSoundId, volumePercent: number): Promise<void>;
  /** Speaks a short announcement (macOS voice). */
  say(text: string, volumePercent: number): Promise<void>;
}

export interface SecretPort {
  set(token: string): Promise<void>;
  get(): Promise<string | null>;
  remove(): Promise<void>;
}

export type Unlisten = () => void;

export interface EventsPort {
  onTrayAction(handler: (id: string) => void): Promise<Unlisten>;
  onOverlaySkip(handler: () => void): Promise<Unlisten>;
  /** Native once-per-second pulse: keeps the timer exact while the window is hidden. */
  onHeartbeat(handler: () => void): Promise<Unlisten>;
}

/** What this device can do. The UI hides what is not available instead of showing dead switches. */
export interface PlatformFeatures {
  /** Menu bar, popover, notch island, Dock, full-screen break overlay (macOS desktop). */
  desktopShell: boolean;
  /** Do Not Disturb / mute / pause music / hide apps. */
  focusControl: boolean;
  /** A vault folder can be read and written (desktop). */
  obsidian: boolean;
  /** Alerts reach the user while the app is in the background (scheduled notifications). */
  backgroundAlerts: boolean;
  /** Phone-sized layout with a bottom tab bar. */
  mobileLayout: boolean;
}

export interface Platform {
  readonly name: 'tauri' | 'android' | 'browser';
  readonly features: PlatformFeatures;
  focus: FocusPort;
  overlay: OverlayPort;
  tray: TrayPort;
  island: IslandPort;
  app: AppPort;
  vault: import('../sync/vault').VaultPort;
  /** Native folder chooser. null = cancelled. */
  pickFolder(): Promise<string | null>;
  notifier: NotifierPort;
  sound: SoundPort;
  secrets: SecretPort;
  events: EventsPort;
  /** Opens a Notion page in the user's default browser. */
  openNotion(pageId: string): Promise<void>;
  kv: import('../storage/kv').KeyValueStore;
  http: import('../sync/http').HttpClient;
}

export type FocusFeatures = Pick<
  DeviceSettings,
  | 'dndDuringFocus'
  | 'dndShortcutOn'
  | 'dndShortcutOff'
  | 'muteAudioDuringFocus'
  | 'pauseMusicDuringFocus'
  | 'blockedApps'
  | 'blockedAppsAction'
>;
