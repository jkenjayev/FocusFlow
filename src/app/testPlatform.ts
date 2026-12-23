import { FakeNotion } from '../sync/fakeNotion';
import { MemoryKv } from '../storage/kv';
import type { Platform, PlatformFeatures, Posture, SilenceAccess, TimerNotice } from '../platform/ports';
import type { IslandState } from '../core/island';
import { MemoryVault } from '../sync/vault';
import type { CalendarAccess, CalendarEvent, CalendarInfo } from '../core/calendar';

export interface FakeEnv {
  platform: Platform;
  calls: string[];
  kv: MemoryKv;
  notion: FakeNotion;
  secret: { token: string | null };
  failing: Set<string>;
  /** Every signal played: 'play:Hero@70' or 'say:...@70'. */
  chimes: string[];
  notifications: string[];
  scheduled: Array<{ at: number; title: string }>;
  /** Every live-countdown notice: null = removed. */
  notices: Array<TimerNotice | null>;
  cancels: { n: number };
  overlays: Array<{ kind: string; allowSkip: boolean; theme: string; lang?: string; quoteId?: string; blockGoal?: string; cycleGoal?: string; liked?: boolean }>;
  clickModes: string[];
  dock: boolean[];
  vault: MemoryVault;
  picked: { path: string | null };
  islandModes: string[];
  islandStates: IslandState[];
  tray: Array<string | null>;
  /** Every language the classic tray menu was told about. */
  trayLanguages: string[];
  hiddenWithNotch: boolean[];
  trayHandlers: Array<(id: string, at?: number) => void>;
  skipHandlers: Array<() => void>;
  playerHandlers: Array<(s: import('../platform/ports').PlayerStatus) => void>;
  /** Lay the phone down / pick it up. */
  postureHandlers: Array<(p: Posture, at?: number) => void>;
  silence: { access: SilenceAccess };
  /** The fake Mac calendar store. `logged` holds one entry per distinct session uid (like the real marker check). */
  cal: {
    access: CalendarAccess;
    /** What the permission prompt answers. */
    grant: boolean;
    calendars: CalendarInfo[];
    events: CalendarEvent[];
    logged: Array<{ calendarId: string; uid: string; title: string; startsAt: number; endsAt: number }>;
    queries: Array<{ from: number; to: number; ids: string[] }>;
  };
}

/** A complete in-memory Platform: records every OS call so tests can assert on them. */
export const PHONE_FEATURES: PlatformFeatures = { desktopShell: false, focusControl: false, obsidian: false, backgroundAlerts: true, mobileLayout: true, calendar: false, faceDown: true, ambience: true };

export function fakePlatform(features?: PlatformFeatures): FakeEnv {
  const calls: string[] = [];
  const failing = new Set<string>();
  const kv = new MemoryKv();
  const notion = new FakeNotion();
  const secret = { token: null as string | null };
  const chimes: string[] = [];
  const notifications: string[] = [];
  const scheduled: Array<{ at: number; title: string }> = [];
  const notices: Array<TimerNotice | null> = [];
  const cancels = { n: 0 };
  const overlays: Array<{ kind: string; allowSkip: boolean; theme: string; lang?: string; quoteId?: string; blockGoal?: string; cycleGoal?: string; liked?: boolean }> = [];
  const clickModes: string[] = [];
  const dock: boolean[] = [];
  const vault = new MemoryVault(() => Date.now());
  const picked = { path: '/Users/me/Vault' as string | null };
  const islandModes: string[] = [];
  const islandStates: IslandState[] = [];
  const tray: Array<string | null> = [];
  const trayLanguages: string[] = [];
  const hiddenWithNotch: boolean[] = [];
  const trayHandlers: Array<(id: string, at?: number) => void> = [];
  const skipHandlers: Array<() => void> = [];
  const postureHandlers: FakeEnv['postureHandlers'] = [];
  const silence: FakeEnv['silence'] = { access: features?.mobileLayout ? 'needed' : 'unavailable' };
  const playerHandlers: Array<(s: import('../platform/ports').PlayerStatus) => void> = [];

  const cal: FakeEnv['cal'] = {
    access: 'notDetermined',
    grant: true,
    calendars: [
      { id: 'cal-icloud', title: 'Home', account: 'iCloud', writable: true },
      { id: 'cal-google', title: 'Work', account: 'Google', writable: true },
      { id: 'cal-holidays', title: 'Holidays', account: 'Subscribed', writable: false },
    ],
    events: [],
    logged: [],
    queries: [],
  };

  const rec = (name: string, value?: unknown) => async () => {
    calls.push(name);
    if (failing.has(name)) throw new Error(`${name} failed`);
    return value as never;
  };

  const platform: Platform = {
    name: features?.mobileLayout ? 'android' : 'browser',
    features: features ?? { desktopShell: true, focusControl: true, obsidian: true, backgroundAlerts: false, mobileLayout: false, calendar: true, faceDown: false, ambience: false },
    kv,
    http: notion,
    sound: {
      play: async (sound, vol) => void chimes.push(`play:${sound}@${vol}`),
      say: async (text, vol) => void chimes.push(`say:${text}@${vol}`),
    },
    secrets: {
      set: async (t) => {
        secret.token = t;
        notion.token = notion.token; // server keeps its own token
      },
      get: async () => secret.token,
      remove: async () => {
        secret.token = null;
      },
    },
    focus: {
      dndEnable: async (on, off) => {
        calls.push(`dnd:on(${on},${off})`);
        if (failing.has('dnd')) throw new Error("Couldn't find shortcut");
      },
      dndDisable: rec('dnd:off'),
      audioSilence: rec('audio:silence'),
      audioRestore: rec('audio:restore'),
      mediaPause: rec('media:pause', []),
      appsHide: async (names, quit) => {
        calls.push(`apps:${quit ? 'quit' : 'hide'}(${names.join(',')})`);
        return names.length;
      },
      appsRunning: async () => ['Safari', 'Telegram'],
      shortcutsList: async () => ['FocusFlow Focus On', 'FocusFlow Sounds On'],
      bgSoundsEnable: async (on, off) => {
        calls.push(`bgs:on(${on},${off})`);
        if (failing.has('bgs')) throw new Error("Couldn't find shortcut");
      },
      bgSoundsDisable: rec('bgs:off'),
    },
    player: {
      start: async (src, vol) => {
        calls.push(`player:start(${src.videoId ?? ''}|${src.playlistId ?? ''}@${vol})`);
        if (failing.has('player')) throw new Error('player failed');
      },
      pause: rec('player:pause'),
      setVolume: async (v) => void calls.push(`player:volume(${v})`),
      stop: rec('player:stop'),
    },
    widgets: {
      available: features?.mobileLayout === true,
      pin: async (kind) => {
        calls.push(`widgets:pin(${kind})`);
        return !failing.has('widgets');
      },
    },
    calendar: {
      status: async () => {
        calls.push('calendar:status');
        if (failing.has('calendar:status')) throw new Error('status failed');
        return cal.access;
      },
      requestAccess: async () => {
        calls.push('calendar:request');
        if (failing.has('calendar:request')) throw new Error('prompt failed');
        cal.access = cal.grant ? 'granted' : 'denied';
        return cal.grant;
      },
      calendars: async () => {
        calls.push('calendar:list');
        return cal.calendars;
      },
      upcoming: async (from, to, ids) => {
        calls.push('calendar:upcoming');
        if (failing.has('calendar:upcoming')) throw new Error('events failed');
        cal.queries.push({ from, to, ids });
        return cal.events.filter((e) => e.endsAt > from && e.startsAt < to && (ids.length === 0 || ids.includes(e.calendarId)));
      },
      logSession: async (r) => {
        calls.push(`calendar:log(${r.uid})`);
        if (failing.has('calendar:log')) throw new Error('save failed');
        if (!cal.logged.some((x) => x.uid === r.uid)) cal.logged.push(r);
        return `event-${r.uid}`;
      },
    },
    overlay: {
      show: async (r) => {
        overlays.push({ kind: r.kind, allowSkip: r.allowSkip, theme: r.theme, lang: r.lang, quoteId: r.quoteId, blockGoal: r.blockGoal, cycleGoal: r.cycleGoal, liked: r.liked });
        calls.push('overlay:show');
      },
      hide: async () => void calls.push('overlay:hide'),
    },
    posture: {
      watch: async (on) => void calls.push(`posture:watch(${on})`),
      hold: async (until) => void calls.push(`posture:hold(${until})`),
      onChange: async (h) => {
        postureHandlers.push(h);
        return () => undefined;
      },
    },
    ambience: {
      start: async (kind, vol) => void calls.push(`ambience:start(${kind}@${vol})`),
      stop: rec('ambience:stop'),
    },
    silence: { access: async () => silence.access, openSettings: rec('silence:settings') },
    tray: { setTitle: async (t) => void tray.push(t), setClickMode: async (m) => void clickModes.push(m), setLanguage: async (l) => void trayLanguages.push(l), setHiddenWithNotch: async (h) => void hiddenWithNotch.push(h) },
    vault,
    pickFolder: async () => picked.path,
    app: { setDockVisible: async (v) => void dock.push(v) },
    island: {
      configure: async (mode) => {
        islandModes.push(mode);
        return mode === 'off' ? 'off' : 'notch';
      },
      update: async (st) => void islandStates.push(st),
    },
    notifier: {
      notify: async (title) => void notifications.push(title),
      schedule: async (at, title) => void scheduled.push({ at, title }),
      cancelScheduled: async () => void (cancels.n += 1),
      timerNotice: async (n) => void notices.push(n),
    },
    events: {
      onTrayAction: async (h) => {
        trayHandlers.push(h);
        return () => undefined;
      },
      onOverlaySkip: async (h) => {
        skipHandlers.push(h);
        return () => undefined;
      },
      onHeartbeat: async () => () => undefined,
      onPlayerStatus: async (h) => {
        playerHandlers.push(h);
        return () => undefined;
      },
    },
    openNotion: async (id) => void calls.push(`open:${id}`),
  };
  return { platform, calls, kv, notion, secret, failing, chimes, notifications, scheduled, notices, cancels, overlays, clickModes, dock, vault, picked, islandModes, islandStates, tray, trayLanguages, hiddenWithNotch, trayHandlers, skipHandlers, playerHandlers, postureHandlers, silence, cal };
}
