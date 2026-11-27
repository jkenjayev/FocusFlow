import { invoke } from '@tauri-apps/api/core';
import { Importance, Schedule, cancel, createChannel, isPermissionGranted, removeActive, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { openUrl } from '@tauri-apps/plugin-opener';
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
export const ONGOING_ID = 7002;
export const CHANNEL_ALERTS = 'focusflow-alerts';
export const CHANNEL_TIMER = 'focusflow-timer';

let channelsReady: Promise<void> | null = null;
function ensureChannels(): Promise<void> {
  channelsReady ??= (async () => {
    await createChannel({ id: CHANNEL_ALERTS, name: 'Timer alerts', description: 'Sound when a focus block or break ends', importance: Importance.High, vibration: true });
    await createChannel({ id: CHANNEL_TIMER, name: 'Running timer', description: 'Shows that a timer is running', importance: Importance.Low });
  })().catch(() => undefined);
  return channelsReady;
}

async function allowed(): Promise<boolean> {
  return (await isPermissionGranted()) || (await requestPermission()) === 'granted';
}

const timeLabel = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/**
 * Android: same engine and UI, phone layout, notifications instead of the Mac's menu bar.
 * The OS posts the end-of-phase alert even when the app is in the background, and an ongoing
 * notice shows when the running phase ends. Desktop-only controls are reported as unavailable.
 */
export function createAndroidPlatform(): Platform {
  const noop = async () => undefined;
  return {
    name: 'android',
    features: { desktopShell: false, focusControl: false, obsidian: false, backgroundAlerts: true, mobileLayout: true },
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
    },
    overlay: { show: noop, hide: noop },
    tray: { setTitle: noop, setClickMode: noop },
    island: { configure: async () => 'unavailable', update: noop },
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
        // And a quiet ongoing notice that says when the running phase ends.
        sendNotification({ id: ONGOING_ID, title: 'FocusFlow is running', body: `Ends at ${timeLabel(at)}`, channelId: CHANNEL_TIMER, ongoing: true, autoCancel: false });
      },
      async cancelScheduled() {
        await cancel([ALERT_ID]).catch(() => undefined);
        await removeActive([{ id: ONGOING_ID }]).catch(() => undefined);
      },
    },
    events: {
      onTrayAction: async () => () => undefined,
      onOverlaySkip: async () => () => undefined,
      onHeartbeat: async () => () => undefined,
    },
    openNotion: async (pageId) => {
      await openUrl(`https://www.notion.so/${pageId.replace(/-/g, '')}`);
    },
  };
}
