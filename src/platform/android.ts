import { addPluginListener, invoke } from '@tauri-apps/api/core';
import { Importance, Schedule, cancel, createChannel, isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { openUrl } from '@tauri-apps/plugin-opener';
import { getActiveLanguage, t, type Lang } from '../i18n';
import '../i18n/messages';
import type { KeyValueStore } from '../storage/kv';
import { TauriHttpClient } from '../sync/tauriHttp';
import { MemoryVault } from '../sync/vault';
import type { FocusPort, Platform, PosturePort, SilencePort, TimerNotice } from './ports';
import { noPhonePorts } from './noPhone';
import { WebAudioSound } from './sound';
import { WebAmbience } from './webAmbience';

class AndroidKv implements KeyValueStore {
  get(key: string) {
    return invoke<string | null>('storage_get', { name: key });
  }
  set(key: string, value: string) {
    return invoke<void>('storage_set', { name: key, value });
  }
  remove(key: string) {
    return invoke<void>('storage_remove', { name: key });
  }
}

/**
 * The arguments of the native `show` command: flat lists, because the Kotlin side reads them with
 * plain fields (no nested objects). Without `live`, the notification is the classic countdown.
 */
export function timerShowArgs(notice: TimerNotice): Record<string, unknown> {
  const live = notice.live;
  return {
    title: notice.title,
    text: notice.text,
    endsAt: notice.endsAt ?? 0,
    paused: notice.paused,
    kind: live?.kind ?? 'focus',
    theme: live?.theme ?? 'aurora',
    plannedSeconds: live?.plannedSeconds ?? 0,
    remainingMs: Math.max(0, Math.round(live?.remainingMs ?? 0)),
    segmentKinds: live?.segments.map((x) => x.kind) ?? [],
    segmentSeconds: live?.segments.map((x) => Math.max(1, Math.round(x.seconds))) ?? [],
    index: live?.index ?? 0,
    toggleLabel: live?.toggleLabel ?? '',
    skipLabel: live?.skipLabel ?? '',
  };
}

/** Fixed ids so a new alert replaces the old one and cancelling is exact. */
export const ALERT_ID = 7001;
export const CHANNEL_ALERTS = 'focusflow-alerts';

/**
 * The app is drawn edge to edge, and Android's web view does not fill in `env(safe-area-inset-*)`.
 * Ask the native side for the status-bar and navigation-bar heights and expose them to the CSS as
 * `--safe-top` / `--safe-bottom`. Falls back to sensible phone values if the call fails.
 */
export async function applySafeArea(
  root: { style: { setProperty(name: string, value: string): void } },
  ask: () => Promise<{ top?: number; bottom?: number } | null> = () => invoke('plugin:timer|insets'),
): Promise<void> {
  const r = await ask().catch(() => null);
  const clamp = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 200 ? v : fallback);
  root.style.setProperty('--safe-top', `${clamp(r?.top, 28)}px`);
  root.style.setProperty('--safe-bottom', `${clamp(r?.bottom, 16)}px`);
}

/** Only these may come from a notification button: anything else is ignored. */
export const ALLOWED_ACTIONS = new Set(['toggle', 'skip']);

let channelsReady: Promise<void> | null = null;
let channelsLang: Lang | null = null;
/** Creates the alert channel, and again when the app language changes so its name follows it. */
function ensureChannels(): Promise<void> {
  const lang = getActiveLanguage();
  if (channelsReady === null || channelsLang !== lang) {
    channelsLang = lang;
    channelsReady = (async () => {
      await createChannel({
        id: CHANNEL_ALERTS,
        name: t('runtime.android.channelName'),
        description: t('runtime.android.channelDescription'),
        importance: Importance.High,
        vibration: true,
      });
    })().catch(() => undefined);
  }
  return channelsReady;
}

async function allowed(): Promise<boolean> {
  return (await isPermissionGranted()) || (await requestPermission()) === 'granted';
}

/** The motion sensor, through the native `timer` plugin. */
const nativePosture: PosturePort = {
  watch: (on) => invoke('plugin:timer|watchPosture', { on }),
  hold: (until) => invoke('plugin:timer|holdPosture', { until: until ?? 0 }),
  onChange: async (handler) => {
    const listener = await addPluginListener<{ posture?: string; at?: number }>('timer', 'posture', (e) => {
      if (e?.posture !== 'down' && e?.posture !== 'up') return;
      handler(e.posture, typeof e.at === 'number' && Number.isFinite(e.at) ? e.at : undefined);
    }).catch(() => null);
    return () => void listener?.unregister();
  },
};

const nativeSilence: SilencePort = {
  access: async () => ((await invoke<{ granted?: boolean } | null>('plugin:timer|silenceAccess'))?.granted === true ? 'granted' : 'needed'),
  openSettings: () => invoke('plugin:timer|silenceSettings'),
};

/** Android's own Do Not Disturb needs no Shortcuts, unlike the Mac's. */
const nativeDnd: Pick<FocusPort, 'dndEnable' | 'dndDisable'> = {
  dndEnable: (_on, _off, until) =>
    invoke<void>('plugin:timer|silence', { on: true, until: until ?? 0 }).catch(() => {
      throw new Error(t('runtime.focus.silenceNotAllowed'));
    }),
  dndDisable: () => invoke('plugin:timer|silence', { on: false }),
};

/**
 * Android: same engine and UI, phone layout, notifications instead of the Mac's menu bar.
 * The OS posts the end-of-phase alert even when the app is in the background, and a native
 * ongoing notification counts the time down live (the Mac menu-bar timer's counterpart). Desktop-only controls are reported as unavailable.
 */
export type PhoneOs = 'android' | 'ios';

/** Android and iOS share this platform: the native `timer` plugin has the same commands on both. */
export function createAndroidPlatform(os: PhoneOs = 'android'): Platform {
  const noop = async () => undefined;
  // Apple lets no app switch Do Not Disturb; the iOS motion sensor part is not written yet.
  const android = os === 'android';
  if (typeof document !== 'undefined') {
    void applySafeArea(document.documentElement);
    // Rotation and split screen change the bars.
    window.addEventListener('resize', () => void applySafeArea(document.documentElement));
  }
  return {
    name: os,
    features: { desktopShell: false, focusControl: false, obsidian: false, backgroundAlerts: true, mobileLayout: true, calendar: false, faceDown: android, ambience: true },
    kv: new AndroidKv(),
    http: new TauriHttpClient(),
    sound: new WebAudioSound(),
    secrets: {
      set: (token) => invoke('secret_set', { token }),
      get: () => invoke('secret_get'),
      remove: () => invoke('secret_delete'),
    },
    focus: {
      ...(android ? nativeDnd : { dndEnable: noop, dndDisable: noop }),
      audioSilence: noop,
      audioRestore: noop,
      mediaPause: async () => [],
      appsHide: async () => 0,
      appsRunning: async () => [],
      shortcutsList: async () => [],
      bgSoundsEnable: noop,
      bgSoundsDisable: noop,
    },
    player: { start: noop, pause: noop, setVolume: noop, stop: noop },
    calendar: { status: async () => 'unavailable', requestAccess: async () => false, calendars: async () => [], upcoming: async () => [], logSession: async () => '' },
    overlay: { show: noop, hide: noop },
    posture: android ? nativePosture : noPhonePorts().posture,
    silence: android ? nativeSilence : noPhonePorts().silence,
    ambience: new WebAmbience(),
    tray: { setTitle: noop, setClickMode: noop, setLanguage: noop, setHiddenWithNotch: noop },
    // No island on a phone: its summary feeds the home-screen widgets instead.
    island: {
      configure: async () => 'unavailable',
      update: async (state) => {
        await invoke('plugin:timer|widget', { state: JSON.stringify(state) }).catch(() => undefined);
      },
    },
    widgets: {
      available: true,
      pin: async (kind) => {
        const r = await invoke<{ requested?: boolean }>('plugin:timer|pinWidget', { kind }).catch(() => null);
        return r?.requested === true;
      },
    },
    app: { setDockVisible: noop },
    vault: new MemoryVault(), // not used: Obsidian is desktop-only for now
    pickFolder: async () => null,
    notifier: {
      async notify(title, body) {
        if (!(await allowed())) return;
        if (os === 'android') await ensureChannels();
        sendNotification({ title, body, channelId: CHANNEL_ALERTS });
      },
      async schedule(at, title, body) {
        if (!(await allowed())) return;
        if (os === 'android') await ensureChannels();
        // The alert the OS posts at the end, even with the app in the background.
        sendNotification({ id: ALERT_ID, title, body, channelId: CHANNEL_ALERTS, schedule: Schedule.at(new Date(at), false, true) });
      },
      async cancelScheduled() {
        await cancel([ALERT_ID]).catch(() => undefined);
      },
      async timerNotice(notice) {
        if (notice === null) {
          await invoke('plugin:timer|hide').catch(() => undefined);
          return;
        }
        if (!(await allowed())) return;
        await invoke('plugin:timer|show', timerShowArgs(notice)).catch(() => undefined);
      },
    },
    events: {
      // The Live Update's buttons (Pause / Resume / Skip) arrive as the same actions as the Mac menu bar's.
      onTrayAction: async (handler) => {
        const listener = await addPluginListener<{ id?: string; at?: number }>('timer', 'action', (e) => {
          if (typeof e?.id !== 'string' || !ALLOWED_ACTIONS.has(e.id)) return;
          handler(e.id, typeof e.at === 'number' && Number.isFinite(e.at) ? e.at : undefined);
        }).catch(() => null);
        return () => void listener?.unregister();
      },
      onOverlaySkip: async () => () => undefined,
      onHeartbeat: async () => () => undefined,
      onPlayerStatus: async () => () => undefined,
    },
    openNotion: async (pageId) => {
      await openUrl(`https://www.notion.so/${pageId.replace(/-/g, '')}`);
    },
  };
}
