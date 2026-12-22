import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification';
import type { KeyValueStore } from '../storage/kv';
import { TauriHttpClient } from '../sync/tauriHttp';
import { playerQuery, type YouTubeSource } from '../core/youtube';
import { t } from '../i18n';
import '../i18n/messages';
import { noPhonePorts } from './noPhone';
import type { Platform } from './ports';

class TauriKv implements KeyValueStore {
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

/** Remembers what is loaded so the same source resumes (keeps its position) instead of restarting. */
function createPlayerPort(): import('./ports').PlayerPort {
  let loaded: string | null = null;
  const keyOf = (src: YouTubeSource) => `${src.videoId ?? ''}|${src.playlistId ?? ''}`;
  return {
    async start(src, volume) {
      const key = keyOf(src);
      if (loaded === key) {
        await invoke('player_resume');
        await invoke('player_volume', { volume });
        return;
      }
      loaded = key;
      await invoke('player_start', { video: src.videoId ?? null, list: src.playlistId ?? null, volume });
    },
    pause: () => invoke('player_pause'),
    setVolume: (volume) => invoke('player_volume', { volume }),
    async stop() {
      loaded = null;
      await invoke('player_stop');
    },
  };
}

export { playerQuery };

export function createTauriPlatform(): Platform {
  return {
    name: 'tauri',
    features: { desktopShell: true, focusControl: true, obsidian: true, backgroundAlerts: false, mobileLayout: false, calendar: true, faceDown: false, ambience: false },
    kv: new TauriKv(),
    http: new TauriHttpClient(),
    sound: {
      play: (sound, volume) => (sound === 'none' ? Promise.resolve() : invoke('sound_play', { name: sound, volume })),
      say: (text, volume) => invoke('sound_say', { text, volume }),
    },
    secrets: {
      set: (token) => invoke('secret_set', { token }),
      get: () => invoke('secret_get'),
      remove: () => invoke('secret_delete'),
    },
    focus: {
      dndEnable: (on, off) => invoke('focus_dnd_enable', { on, off }),
      dndDisable: () => invoke('focus_dnd_disable'),
      audioSilence: () => invoke('focus_audio_silence'),
      audioRestore: () => invoke('focus_audio_restore'),
      mediaPause: () => invoke('focus_media_pause'),
      appsHide: (names, quit) => invoke('focus_apps_hide', { names, quit }),
      appsRunning: () => invoke('focus_apps_running'),
      shortcutsList: () => invoke('focus_shortcuts_list'),
      bgSoundsEnable: (on, off) => invoke('focus_bgsounds_enable', { on, off }),
      bgSoundsDisable: () => invoke('focus_bgsounds_disable'),
    },
    player: createPlayerPort(),
    widgets: { available: false, pin: async () => false },
    calendar: {
      status: () => invoke('calendar_status'),
      requestAccess: () => invoke('calendar_request_access'),
      calendars: () => invoke('calendar_list'),
      upcoming: (from, to, calendarIds) => invoke('calendar_upcoming', { from, to, calendarIds }),
      logSession: (r) => invoke('calendar_log', { calendarId: r.calendarId, uid: r.uid, title: r.title, startsAt: r.startsAt, endsAt: r.endsAt }),
    },
    overlay: {
      show: (request) => invoke('overlay_show', { request }),
      hide: () => invoke('overlay_hide'),
    },
    ...noPhonePorts(),
    tray: {
      setTitle: (title) => invoke('tray_set_title', { title }),
      setClickMode: (mode) => invoke('tray_set_click_mode', { mode }),
      setHiddenWithNotch: (hide) => invoke('tray_set_hide_when_notch', { hide }),
      setLanguage: (lang) => invoke('tray_set_language', { lang }),
    },
    island: {
      configure: (mode) => invoke<'off' | 'notch' | 'float' | 'unavailable'>('island_configure', { mode }),
      update: (state) => invoke('island_update', { state: JSON.stringify(state) }),
    },
    vault: {
      check: (root) => invoke('vault_check', { root }),
      list: (root, dir) => invoke('vault_list', { root, dir }),
      read: (root, rel) => invoke('vault_read', { root, rel }),
      write: (root, rel, content) => invoke('vault_write', { root, rel, content }),
    },
    async pickFolder() {
      const chosen = await openDialog({ directory: true, multiple: false, title: t('runtime.pickVault') });
      return typeof chosen === 'string' ? chosen : null;
    },
    app: { setDockVisible: (visible) => invoke('app_set_dock_visible', { visible }) },
    notifier: {
      async notify(title, body) {
        let granted = await isPermissionGranted();
        if (!granted) granted = (await requestPermission()) === 'granted';
        if (granted) sendNotification({ title, body });
      },
      schedule: async () => undefined, // desktop alerts fire from the running app
      cancelScheduled: async () => undefined,
      timerNotice: async () => undefined, // the menu bar shows the countdown on the desktop
    },
    events: {
      onTrayAction: (handler) => listen<string>('tray-action', (e) => handler(e.payload)),
      onOverlaySkip: (handler) => listen('overlay-skip', () => handler()),
      onHeartbeat: (handler) => listen('heartbeat', () => handler()),
      onPlayerStatus: (handler) => listen<{ state: 'loading' | 'playing' | 'paused' | 'error'; message?: string; title?: string; position?: number; duration?: number; silent?: boolean }>('player-status', (e) => handler(e.payload)),
    },
    openNotion: (pageId) => invoke('open_notion_page', { pageId }),
  };
}
