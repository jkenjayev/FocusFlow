import type { YouTubeSource } from '../core/youtube';
import type { Ambience, DeviceSettings, IslandMode, PhaseKind, SignalSoundId, ThemeId } from '../core/types';

/** OS features, behind interfaces so logic is testable and other platforms can plug in later. */
export interface FocusPort {
  /** `until` (epoch ms): when the phase ends, so a phone can lift the silence even if the app is gone by then. */
  dndEnable(onShortcut: string, offShortcut: string, until?: number): Promise<void>;
  dndDisable(): Promise<void>;
  audioSilence(): Promise<void>;
  audioRestore(): Promise<void>;
  mediaPause(): Promise<string[]>;
  appsHide(names: string[], quit: boolean): Promise<number>;
  appsRunning(): Promise<string[]>;
  shortcutsList(): Promise<string[]>;
  /** macOS Hearing > Background Sounds, switched with two user-made Shortcuts (like Do Not Disturb). */
  bgSoundsEnable(onShortcut: string, offShortcut: string): Promise<void>;
  bgSoundsDisable(): Promise<void>;
}

/** Focus music: a YouTube video or playlist in a hidden player. */
export interface PlayerStatus {
  state: 'loading' | 'playing' | 'paused' | 'error';
  message?: string;
  /** The video's title (cleaned by the app, at most 100 characters). */
  title?: string;
  /** Whole seconds played of the current video, and its length (absent for a live stream). */
  position?: number;
  duration?: number;
  /** It says "playing" but YouTube keeps muting the sound again. */
  silent?: boolean;
  /** An ad is showing: position and duration are the ad's, so they are not shown or seekable. */
  ad?: boolean;
}

export interface PlayerPort {
  /** Starts the source (or resumes it if it is already loaded) at the given volume 0..100. */
  start(src: YouTubeSource, volume: number): Promise<void>;
  pause(): Promise<void>;
  setVolume(volume: number): Promise<void>;
  /** Closes the hidden player. */
  stop(): Promise<void>;
}

/** The Mac's calendar store: iCloud, Google, Exchange... whatever accounts the Mac already has. */
export interface CalendarPort {
  status(): Promise<import('../core/calendar').CalendarAccess>;
  /** Shows the system permission prompt (once). true = allowed. */
  requestAccess(): Promise<boolean>;
  calendars(): Promise<import('../core/calendar').CalendarInfo[]>;
  /** Events that overlap [fromMs, toMs]; `calendarIds` empty = every calendar. */
  upcoming(fromMs: number, toMs: number, calendarIds: string[]): Promise<import('../core/calendar').CalendarEvent[]>;
  /** Writes one finished focus block. Logging the same `uid` twice creates one event. Returns the event id. */
  logSession(req: { calendarId: string; uid: string; title: string; startsAt: number; endsAt: number }): Promise<string>;
}

/** Home-screen widgets (Android). The app pushes its summary through `island.update`; this only adds them to the screen. */
export interface WidgetsPort {
  /** This device can show FocusFlow widgets. */
  readonly available: boolean;
  /** Asks the launcher to add a widget (the user confirms in a system dialog). false = it could not be asked. */
  pin(kind: 'timer' | 'today' | 'dashboard'): Promise<boolean>;
}

export interface OverlayRequest {
  /** A break, or "quote": the full-screen quote shown right after a break. */
  kind: Exclude<PhaseKind, 'focus'> | 'quote';
  endsAt: number;
  allowSkip: boolean;
  nextLabel: string;
  theme: ThemeId;
  /** Language of the overlay's text (it is a separate window with its own page). */
  lang?: import('../i18n').Lang;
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
  /** The language of the classic right-click menu (the popover and island follow the summary they are sent). */
  setLanguage(lang: import('../i18n').Lang): Promise<void>;
  /** Hide the menu-bar icon while the notch island is showing (the app keeps it when the island cannot show). */
  setHiddenWithNotch(hide: boolean): Promise<void>;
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

/** How the phone lies: 'down' = still, with its screen on the table. */
export type Posture = 'down' | 'up';

/** Phones: "lay it down to focus". */
export interface PosturePort {
  /** Start or stop reading the motion sensor. */
  watch(on: boolean): Promise<void>;
  /** While the phone lies face down, keep it awake with a dark screen until this time (null = let it sleep). */
  hold(until: number | null): Promise<void>;
  /** `at`: when the phone was moved (Unix ms). */
  onChange(handler: (posture: Posture, at?: number) => void): Promise<Unlisten>;
}

/** Steady background sound, made on the device. */
export interface AmbiencePort {
  /** Plays it, or changes what is playing. Volume 0..100. */
  start(kind: Exclude<Ambience, 'off'>, volume: number): Promise<void>;
  stop(): Promise<void>;
}

/** Phones: may the app silence notifications? The user allows it once, in the system settings. */
export type SilenceAccess = 'granted' | 'needed' | 'unavailable';
export interface SilencePort {
  access(): Promise<SilenceAccess>;
  openSettings(): Promise<void>;
}

/** What the Android status bar / notification shade shows while a phase runs or is paused. */
export interface TimerNotice {
  title: string;
  text: string;
  /** Epoch ms when the running phase ends (the system counts down to it by itself); null when paused. */
  endsAt: number | null;
  paused: boolean;
  /**
   * Phones: what the Live Update draws (Android 16+ progress notification on the lock screen and a
   * status-bar chip): the whole cycle as segments, the phase colours and the action buttons.
   */
  live?: TimerLive;
}

export interface TimerLive {
  kind: PhaseKind;
  theme: string;
  plannedSeconds: number;
  remainingMs: number;
  /** The cycle, one entry per phase, and which one is current. */
  segments: Array<{ kind: PhaseKind; seconds: number }>;
  index: number;
  /** Button labels in the app's language. An empty skip label means no skip button (firm breaks). */
  toggleLabel: string;
  skipLabel: string;
  /** Firm break mode: the break cannot be paused either. */
  locked: boolean;
}

export interface NotifierPort {
  notify(title: string, body: string): Promise<void>;
  /**
   * Phones: ask the OS to post a notification at `at` (epoch ms) even if the app is in the
   * background, and keep an ongoing notice while the timer runs. No-ops on the desktop.
   */
  schedule(at: number, title: string, body: string): Promise<void>;
  /** Removes the scheduled end-of-phase alert (pause, skip, reset, phase over). */
  cancelScheduled(): Promise<void>;
  /**
   * Phones: the live countdown in the status bar / shade (the Mac's menu-bar timer). `null` removes it.
   * No-op on the desktop, where the menu bar shows it.
   */
  timerNotice(notice: TimerNotice | null): Promise<void>;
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
  /** `at`: when the button was pressed (Unix ms), if the press may reach the app late (phone lock screen). */
  onTrayAction(handler: (id: string, at?: number) => void): Promise<Unlisten>;
  onOverlaySkip(handler: () => void): Promise<Unlisten>;
  /** Native once-per-second pulse: keeps the timer exact while the window is hidden. */
  onHeartbeat(handler: () => void): Promise<Unlisten>;
  /** What the hidden YouTube player is doing (playing, blocked from embedding, ...). */
  onPlayerStatus(handler: (s: PlayerStatus) => void): Promise<Unlisten>;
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
  /** The Mac's calendars can be read and written. */
  calendar: boolean;
  /** The motion sensor can tell that the phone lies face down. */
  faceDown: boolean;
  /** Rain and noise can be played while you focus. */
  ambience: boolean;
}

export interface Platform {
  readonly name: 'tauri' | 'android' | 'ios' | 'browser';
  readonly features: PlatformFeatures;
  focus: FocusPort;
  player: PlayerPort;
  calendar: CalendarPort;
  widgets: WidgetsPort;
  overlay: OverlayPort;
  posture: PosturePort;
  ambience: AmbiencePort;
  silence: SilencePort;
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
  | 'focusMusicEnabled'
  | 'focusMusicUrl'
  | 'focusMusicVolume'
  | 'bgSoundsDuringFocus'
  | 'bgSoundsShortcutOn'
  | 'bgSoundsShortcutOff'
  | 'ambience'
  | 'ambienceVolume'
>;
