import { createStore, type StoreApi } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { DEFAULT_SETTINGS } from '../core/settings';
import type { EngineSnapshot } from '../core/engine';
import type { Profile, SessionRecord, Settings } from '../core/types';
import type { IslandStatus, PlatformFeatures, PlayerStatus, SilenceAccess } from '../platform/ports';
import type { QuoteLikes } from '../core/quotes';
import type { Todos } from '../core/todos';
import { EMPTY_CALENDAR_VIEW, type CalendarView } from '../app/calendarSync';

export type Tab = 'focus' | 'todos' | 'dashboard' | 'history' | 'quotes' | 'settings';

export type SyncStatus = 'idle' | 'syncing' | 'ok' | 'error';

export interface SyncView {
  status: SyncStatus;
  lastSyncAt: number | null;
  message: string | null;
  /** Records waiting to be uploaded. */
  pending: number;
}

export interface AppState {
  ready: boolean;
  platform: 'tauri' | 'android' | 'ios' | 'browser';
  features: PlatformFeatures;
  profile: Profile | null;
  hasToken: boolean;
  settings: Settings;
  snapshot: EngineSnapshot;
  records: SessionRecord[];
  sync: SyncView;
  warnings: string[];
  tab: Tab;
  island: IslandStatus;
  obsidian: SyncView;
  /** The quote shown after the last break (null before the first one). */
  quote: { id: string | null };
  likes: QuoteLikes;
  /** The to-do checklist (with tombstones: use `openTodos` / `doneTodos`). */
  todos: Todos;
  /** What the focus-music player reports; null while it is not running. */
  music: PlayerStatus | null;
  /** The Mac calendar: permission, calendars, upcoming events. */
  calendar: CalendarView;
  /** Phones: may the app silence notifications? */
  silence: SilenceAccess;
  /** Phones: the focus block that just ended, until its summary is closed or the next block starts. */
  finished: SessionRecord | null;
  /** Phones: the phase (session id) for which the user brought the tab bar back. */
  menuFor: string | null;
}

/** Phones: a running phase takes the whole Focus screen, without the tab bar, until the user asks for it. */
export function isImmersive(s: Pick<AppState, 'features' | 'tab' | 'snapshot' | 'menuFor' | 'settings'>): boolean {
  const { kind, status, sessionId } = s.snapshot;
  const wanted = kind === 'focus' || s.settings.breakOverlayEnabled;
  return s.features.mobileLayout && s.tab === 'focus' && status === 'running' && wanted && s.menuFor !== sessionId;
}

export const initialSnapshot: EngineSnapshot = {
  kind: 'focus',
  status: 'idle',
  plannedSeconds: 1500,
  remainingMs: 1_500_000,
  endsAt: null,
  focusCountInCycle: 0,
  sessionId: null,
  cycleGoal: '',
  blockGoal: '',
};

export function createAppStore(): StoreApi<AppState> {
  return createStore<AppState>(() => ({
    ready: false,
    platform: 'browser',
    features: { desktopShell: true, focusControl: true, obsidian: true, backgroundAlerts: false, mobileLayout: false, calendar: true, faceDown: false, ambience: false },
    profile: null,
    hasToken: false,
    settings: DEFAULT_SETTINGS,
    snapshot: initialSnapshot,
    records: [],
    sync: { status: 'idle', lastSyncAt: null, message: null, pending: 0 },
    warnings: [],
    tab: 'focus',
    island: 'off',
    obsidian: { status: 'idle', lastSyncAt: null, message: null, pending: 0 },
    quote: { id: null },
    likes: {},
    todos: {},
    music: null,
    calendar: EMPTY_CALENDAR_VIEW,
    silence: 'unavailable',
    finished: null,
    menuFor: null,
  }));
}

export function useAppState<T>(store: StoreApi<AppState>, selector: (s: AppState) => T): T {
  return useStore(store, selector);
}
