import { invoke } from '@tauri-apps/api/core';
import { Importance, Schedule, cancel, createChannel, isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { openUrl } from '@tauri-apps/plugin-opener';
import { getActiveLanguage, t, type Lang } from '../i18n';
import '../i18n/messages';
import type { KeyValueStore } from '../storage/kv';
import { TauriHttpClient } from '../sync/tauriHttp';
import { MemoryVault } from '../sync/vault';
import type { Platform } from './ports';
import { WebAudioSound } from './sound';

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

/** Fixed ids so a new alert replaces the old one and cancelling is exact. */
export const ALERT_ID = 7001;
export const CHANNEL_ALERTS = 'focusflow-alerts';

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

/**
 * Android: same engine and UI, phone layout, notifications instead of the Mac's menu bar.
 * The OS posts the end-of-phase alert even when the app is in the background, and a native
 * ongoing notification counts the time down live (the Mac menu-bar timer's counterpart). Desktop-only controls are reported as unavailable.
 */
export function createAndroidPlatform(): Platform {
  const noop = async () => undefined;
  return {
    name: 'android',
    features: { desktopShell: false, focusControl: false, obsidian: false, backgroundAlerts: true, mobileLayout: true, calendar: false },
    kv: new AndroidKv(),
    http: new TauriHttpClient(),
    sound: new WebAudioSound(),
    secrets: {
      set: (token) => invoke('secret_set', { token }),
      get: () => invoke('secret_get'),
      remove: () => invoke('secret_delete'),
    },
    focus: {
      dndEnable: noop,
      dndDisable: noop,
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
        await ensureChannels();
        sendNotification({ title, body, channelId: CHANNEL_ALERTS });
      },
      async schedule(at, title, body) {
        if (!(await allowed())) return;
        await ensureChannels();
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
        await invoke('plugin:timer|show', {
          title: notice.title,
          text: notice.text,
          endsAt: notice.endsAt ?? 0,
          paused: notice.paused,
        }).catch(() => undefined);
      },
    },
    events: {
      onTrayAction: async () => () => undefined,
      onOverlaySkip: async () => () => undefined,
      onHeartbeat: async () => () => undefined,
      onPlayerStatus: async () => () => undefined,
    },
    openNotion: async (pageId) => {
      await openUrl(`https://www.notion.so/${pageId.replace(/-/g, '')}`);
    },
  };
}
