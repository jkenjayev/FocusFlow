import type { KeyValueStore } from '../storage/kv';
import { NetworkError, type HttpClient, type HttpRequest, type HttpResponse } from '../sync/http';
import { noPhonePorts } from './noPhone';
import type { Platform } from './ports';
import { MemoryVault } from '../sync/vault';
import { WebAudioSound } from './sound';

/** localStorage-backed store for `npm run dev` in a normal browser (UI work, previews). */
class LocalStorageKv implements KeyValueStore {
  async get(key: string) {
    try {
      return localStorage.getItem(`focusflow:${key}`);
    } catch {
      return null;
    }
  }
  async set(key: string, value: string) {
    try {
      localStorage.setItem(`focusflow:${key}`, value);
    } catch {
      /* storage blocked: run in memory only */
    }
  }
  async remove(key: string) {
    try {
      localStorage.removeItem(`focusflow:${key}`);
    } catch {
      /* ignore */
    }
  }
}

/** Notion sends no CORS headers, so a plain browser cannot reach it: sync only works in the desktop app. */
class BrowserHttp implements HttpClient {
  async request(_req: HttpRequest): Promise<HttpResponse> {
    throw new NetworkError('Notion sync works in the desktop app only (browsers block the Notion API).');
  }
}

export function createBrowserPlatform(): Platform {
  let token: string | null = null; // memory only: never persisted in a browser
  const noop = async () => undefined;
  return {
    name: 'browser',
    features: { desktopShell: true, focusControl: true, obsidian: true, backgroundAlerts: false, mobileLayout: false, calendar: false, faceDown: false, ambience: false },
    kv: new LocalStorageKv(),
    http: new BrowserHttp(),
    sound: new WebAudioSound(),
    secrets: {
      set: async (t) => {
        token = t;
      },
      get: async () => token,
      remove: async () => {
        token = null;
      },
    },
    focus: {
      dndEnable: noop,
      dndDisable: noop,
      audioSilence: noop,
      audioRestore: noop,
      mediaPause: async () => [],
      appsHide: async () => 0,
      appsRunning: async () => ['Safari', 'Slack', 'Telegram', 'Notes'],
      shortcutsList: async () => [],
      bgSoundsEnable: noop,
      bgSoundsDisable: noop,
    },
    player: { start: noop, pause: noop, setVolume: noop, stop: noop },
    widgets: { available: false, pin: async () => false },
    calendar: { status: async () => 'unavailable', requestAccess: async () => false, calendars: async () => [], upcoming: async () => [], logSession: async () => '' },
    overlay: { show: noop, hide: noop },
    ...noPhonePorts(),
    tray: { setTitle: noop, setClickMode: noop, setLanguage: noop, setHiddenWithNotch: noop },
    island: { configure: async () => 'browser', update: noop },
    vault: new MemoryVault(), // preview only: nothing is written to disk in a browser
    pickFolder: async () => '/Browser preview vault',
    app: { setDockVisible: noop },
    notifier: { notify: noop, schedule: noop, cancelScheduled: noop, timerNotice: noop },
    events: {
      onTrayAction: async () => () => undefined,
      onOverlaySkip: async () => () => undefined,
      onHeartbeat: async () => () => undefined,
      onPlayerStatus: async () => () => undefined,
    },
    openNotion: async (pageId) => {
      window.open(`https://www.notion.so/${pageId.replace(/-/g, '')}`, '_blank', 'noopener,noreferrer');
    },
  };
}
