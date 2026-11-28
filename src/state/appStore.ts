import { createStore, type StoreApi } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { DEFAULT_SETTINGS } from '../core/settings';
import type { EngineSnapshot } from '../core/engine';
import type { Profile, SessionRecord, Settings } from '../core/types';
import type { IslandStatus, PlatformFeatures, PlayerStatus } from '../platform/ports';
import type { QuoteLikes } from '../core/quotes';

export type Tab = 'focus' | 'dashboard' | 'history' | 'quotes' | 'settings';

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
  platform: 'tauri' | 'android' | 'browser';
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
  /** What the focus-music player reports; null while it is not running. */
  music: PlayerStatus | null;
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
    features: { desktopShell: true, focusControl: true, obsidian: true, backgroundAlerts: false, mobileLayout: false },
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
    music: null,
  }));
}

export function useAppState<T>(store: StoreApi<AppState>, selector: (s: AppState) => T): T {
  return useStore(store, selector);
}
