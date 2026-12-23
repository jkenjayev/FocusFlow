import type { StoreApi } from 'zustand/vanilla';
import { TimerEngine, systemClock, type Clock, type PersistedEngine } from '../core/engine';
import { formatClock } from '../core/format';
import { buildIslandState } from '../core/island';
import { isLiked, pickQuote, quoteById } from '../core/quotes';
import { parseYouTubeLink } from '../core/youtube';
import {
  DEFAULT_DEVICE,
  extractShared,
  sanitizeDevice,
  sanitizeShared,
} from '../core/settings';
import type { DeviceSettings, Profile, SessionRecord, Settings, SharedSettings } from '../core/types';
import type { Platform } from '../platform/ports';
import { LocalStore, type LocalChange } from '../storage/localStore';
import { readJson, writeJson } from '../storage/kv';
import { NotionApi } from '../sync/notionApi';
import { ensureDatabases } from '../sync/notionSetup';
import { parseNotionPageId } from '../sync/notionUrl';
import { SyncEngine, classify } from '../sync/syncEngine';
import { ObsidianSync } from '../sync/obsidianSync';
import { CalendarSync } from './calendarSync';
import { deviceLocales, getActiveLanguage, resolveLanguage, setActiveLanguage, t } from '../i18n';
import '../i18n/messages';
import { nextEvent } from '../core/calendar';
import { SyncScheduler } from '../sync/syncScheduler';
import type { AppState, Tab } from '../state/appStore';
import { FaceDownFocus } from './faceDownFocus';
import { FocusEnvironment } from './focusEnvironment';
import { Orchestrator } from './orchestrator';
import { SilenceControl } from './silenceControl';
import { Soundscape } from './soundscape';
import { TodoList } from './todoList';

const PROFILE_KEY = 'profile.json';
const DEVICE_KEY = 'device.json';
const ENGINE_KEY = 'engine.json';

interface DeviceFile {
  deviceId: string;
  settings: DeviceSettings;
}

export type ActionResult = { ok: true } | { ok: false; message: string };

/** The settings that decide what the calendar reads or writes: a change re-reads the calendar. */
function calendarKey(d: DeviceSettings): string {
  return JSON.stringify([d.calendarEnabled, d.calendarShowNext, d.calendarReadIds, d.calendarLogEnabled, d.calendarLogId]);
}

function newId(): string {
  return globalThis.crypto.randomUUID();
}

/** Composition root: builds every service and exposes the actions the UI can call. */
export class AppController {
  readonly engine: TimerEngine;
  /** The to-do checklist. */
  readonly todos: TodoList;
  private readonly sync: SyncEngine;
  private readonly obsidian: ObsidianSync;
  private readonly calendar: CalendarSync;
  private readonly scheduler: SyncScheduler;
  private readonly orchestrator: Orchestrator;
  private readonly focusEnv: FocusEnvironment;
  private readonly soundscape: Soundscape;
  private readonly faceDown: FaceDownFocus;
  private readonly silence: SilenceControl;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private lastTick = '';
  private lastIsland = '';
  private trayLanguage = '';
  private readonly clock: Clock;
  private unlisten: Array<() => void> = [];

  private constructor(
    private readonly platform: Platform,
    readonly store: StoreApi<AppState>,
    private readonly local: LocalStore,
    private device: DeviceFile,
    profile: Profile | null,
    persistedEngine: PersistedEngine | null,
    hasToken: boolean,
    clock: Clock,
  ) {
    this.clock = clock;
    const api = new NotionApi({ http: platform.http, getToken: () => platform.secrets.get() });
    this.sync = new SyncEngine({ api, store: local, getProfile: () => this.store.getState().profile });
    this.obsidian = new ObsidianSync({
      vault: platform.vault,
      store: local,
      now: () => clock.now(),
      getConfig: () => ({
        enabled: this.device.settings.obsidianEnabled,
        vaultPath: this.device.settings.obsidianVaultPath,
        folder: this.device.settings.obsidianFolder,
      }),
      language: {
        get: () => ({ value: this.shared.language, updatedAt: this.local.snapshot.shared.updatedAt }),
        // Shared and dirty: it also goes to Notion, and every screen follows (onLocalChanged).
        adopt: (value, at) => this.local.setShared({ ...this.shared, language: value }, at, true),
      },
    });

    this.calendar = new CalendarSync({
      port: platform.calendar,
      kv: platform.kv,
      now: () => clock.now(),
      getSettings: () => this.device.settings,
      onChange: (view) => {
        this.store.setState({ calendar: view });
        this.pushIsland();
      },
    });

    this.engine = new TimerEngine(
      { clock, deviceId: device.deviceId, newId, getSettings: () => this.shared },
      persistedEngine,
    );

    this.todos = new TodoList({
      read: () => local.snapshot.todos,
      write: (todos) => local.setTodos(todos),
      goals: { get: () => this.engine.getSnapshot(), set: (patch) => this.setGoals(patch) },
      now: () => clock.now(),
      newId,
    });

    this.scheduler = new SyncScheduler({
      runSync: () => this.syncNow(),
      isConfigured: () => this.isConnected || this.obsidianConfigured,
      isSyncing: () => this.sync.isSyncing || this.obsidian.isSyncing,
      getPolicy: () => ({
        syncOnChange: this.shared.syncOnChange,
        syncIntervalMinutes: this.shared.syncIntervalMinutes,
      }),
    });

    this.soundscape = new Soundscape(platform.ambience);
    this.faceDown = new FaceDownFocus({
      port: platform.posture,
      snapshot: () => this.engine.getSnapshot(),
      onFocusScreen: () => this.store.getState().profile !== null && this.store.getState().tab === 'focus',
      start: () => this.start(),
      pause: (at) => this.act(() => this.engine.pause(at)),
    });
    this.silence = new SilenceControl({
      port: platform.silence,
      save: (on) => this.updateSettings({ dndDuringFocus: on }),
      onAccess: (access) => this.store.setState({ silence: access }),
    });
    this.focusEnv = new FocusEnvironment(platform.focus, undefined, platform.player, this.soundscape);
    this.orchestrator = new Orchestrator({
      engine: this.engine,
      focusEnv: this.focusEnv,
      overlay: platform.overlay,
      notifier: platform.notifier,
      sound: platform.sound,
      getSettings: () => this.store.getState().settings,
      saveRecord: (r) => this.saveRecord(r),
      persist: () => this.persistEngine(),
      onWarnings: (w) => this.addWarnings(w),
      onBreakCompleted: () => this.afterBreak(),
    });

    store.setState({
      platform: platform.name,
      features: platform.features,
      profile,
      hasToken,
      settings: this.mergedSettings(),
      snapshot: this.engine.getSnapshot(),
      records: local.allRecords(),
      likes: local.snapshot.quoteLikes,
      todos: local.snapshot.todos,
    });
    this.applyLanguage();
    this.refreshSyncView();
    this.refreshObsidianView();
  }

  static async create(platform: Platform, store: StoreApi<AppState>, clock: Clock = systemClock): Promise<AppController> {
    const kv = platform.kv;
    const local = await LocalStore.open(kv);
    const profile = await readJson<Profile>(kv, PROFILE_KEY);
    const stored = await readJson<Partial<DeviceFile>>(kv, DEVICE_KEY);
    const device: DeviceFile = {
      deviceId: typeof stored?.deviceId === 'string' && stored.deviceId ? stored.deviceId : newId(),
      settings: sanitizeDevice(stored?.settings ?? DEFAULT_DEVICE),
    };
    if (!stored?.deviceId) await writeJson(kv, DEVICE_KEY, device);
    const persisted = await readJson<PersistedEngine>(kv, ENGINE_KEY);
    const hasToken = (await platform.secrets.get().catch(() => null)) !== null;

    const app = new AppController(platform, store, local, device, profile, persisted, hasToken, clock);
    await app.afterBoot();
    return app;
  }

  // ---- lifecycle ---------------------------------------------------------

  private async afterBoot(): Promise<void> {
    // Subscribe first so the UI sees everything saved below.
    this.local.subscribe((change) => this.onLocalChanged(change));

    // A phase that finished while the app was closed still counts.
    const recovered = this.engine.takeRecoveredRecord();
    if (recovered) {
      this.saveRecord(recovered);
      this.persistEngine();
    }
    this.orchestrator.start();
    this.scheduler.start();
    await this.calendar.load();
    void this.calendar.refresh();
    await this.platform.app.setDockVisible(this.device.settings.showInDock).catch(() => undefined);
    await this.platform.tray.setClickMode(this.device.settings.menuBarClick).catch(() => undefined);
    // Before the island is configured, so the icon is hidden the moment the notch island shows.
    await this.platform.tray.setHiddenWithNotch(this.device.settings.hideMenuBarIconWithNotch).catch(() => undefined);
    // The tray exists now: say which language its menu uses.
    this.trayLanguage = '';
    this.applyLanguage();
    await this.configureIsland();

    this.unlisten.push(
      await this.platform.events.onTrayAction((id, at) => {
        if (id === 'toggle') this.toggleAt(at);
        if (id === 'skip') this.skip();
        if (id === 'break') this.startBreak();
        if (id === 'settings') this.setTab('settings');
        if (id === 'dashboard') this.setTab('dashboard');
        if (id === 'redo') this.redoCycle();
        if (id === 'start') this.start();
        if (id === 'like') this.toggleLike();
        if (id === 'music') void this.toggleMusic();
        if (id.startsWith('like:')) this.toggleLike(id.slice(5));
      }),
      await this.platform.events.onOverlaySkip(() => this.skip()),
      // Rust heartbeat: the webview may throttle its own timers while the window is hidden.
      await this.platform.events.onHeartbeat(() => this.tick()),
      await this.platform.events.onPlayerStatus((status) => {
        this.store.setState({ music: status });
        this.pushIsland();
      }),
    );
    if (this.platform.features.faceDown) {
      this.unlisten.push(await this.faceDown.listen());
      await this.faceDown.setEnabled(this.device.settings.faceDownFocus);
    }
    void this.silence.refresh();
    this.unlisten.push(this.trackFinishedBlock());
    if (typeof window !== 'undefined') {
      const online = () => this.scheduler.onOnline();
      const visible = () => {
        this.tick();
        if (document.visibilityState === 'visible') void this.silence.refresh();
      };
      window.addEventListener('online', online);
      document.addEventListener('visibilitychange', visible);
      this.unlisten.push(
        () => window.removeEventListener('online', online),
        () => document.removeEventListener('visibilitychange', visible),
      );
    }

    this.ticker = setInterval(() => this.tick(), 250);
    this.store.setState({ ready: true });
  }

  dispose(): void {
    if (this.ticker) clearInterval(this.ticker);
    this.scheduler.stop();
    this.orchestrator.stop();
    for (const u of this.unlisten) u();
    this.unlisten = [];
  }

  /** Waits for queued side effects (used on shutdown and in tests). */
  idle(): Promise<void> {
    return Promise.all([this.orchestrator.idle(), this.calendar.idle()]).then(() => this.local.flush());
  }

  // ---- derived -----------------------------------------------------------

  private get shared(): SharedSettings {
    return this.local.snapshot.shared.value;
  }

  private get obsidianConfigured(): boolean {
    const d = this.device.settings;
    return d.obsidianEnabled && d.obsidianVaultPath !== '';
  }

  private get isConnected(): boolean {
    const p = this.store.getState().profile;
    return Boolean(p?.sessionsDbId && p.settingsDbId);
  }

  private mergedSettings(): Settings {
    return { ...this.shared, ...this.device.settings };
  }

  // ---- timer actions -----------------------------------------------------

  // Each action refreshes the UI snapshot right away instead of waiting for the next tick.
  start = (): void => this.act(() => this.engine.start());

  /** Firm break mode: while a break is the current phase it cannot be skipped, paused or reset. */
  get breakLocked(): boolean {
    return this.store.getState().settings.breakMode === 'firm' && this.engine.getSnapshot().kind !== 'focus';
  }

  private refuseIfLocked(): boolean {
    if (!this.breakLocked) return false;
    this.addWarnings([t('runtime.firmBreak')]);
    return true;
  }

  pause = (): void => {
    if (!this.refuseIfLocked()) this.act(() => this.engine.pause());
  };
  skip = (): void => {
    if (!this.refuseIfLocked()) this.act(() => this.engine.skip());
  };
  /** "Start break": end the running focus early (counted as completed) and begin its break now. */
  startBreak = (): void => {
    if (this.engine.getSnapshot().kind !== 'focus') return;
    this.act(() => this.engine.startBreakNow());
  };
  reset = (): void => {
    if (!this.refuseIfLocked()) this.act(() => this.engine.reset());
  };

  /**
   * Start the current cycle over: the running phase is abandoned (recorded as interrupted),
   * the cycle counter goes back to zero and a fresh focus block starts at once.
   * Refused in firm mode during a break, like skip and reset.
   */
  redoCycle = (): void => {
    if (this.refuseIfLocked()) return;
    // "The same cycle again": the goals stay, only the progress restarts.
    const { cycleGoal, blockGoal } = this.engine.getSnapshot();
    this.act(() => {
      this.engine.reset();
      this.engine.setGoals({ cycleGoal, blockGoal });
      this.engine.start();
    });
  };

  // ---- goals ---------------------------------------------------------------

  /** Cycle goal ("Focus on grammar") and/or the title of the current/next block. */
  setGoals = (patch: { cycleGoal?: string; blockGoal?: string }): void => {
    this.engine.setGoals(patch);
    this.persistEngine();
  };

  toggle = (): void => this.toggleAt(undefined);

  /**
   * Pause / Resume as of `at` (Unix ms): a press on the phone's lock screen can reach a suspended
   * app seconds late, and the pause must count from the press, not from when the app woke up.
   */
  private toggleAt(at: number | undefined): void {
    if (this.engine.getSnapshot().status === 'running') {
      if (!this.refuseIfLocked()) this.act(() => this.engine.pause(at));
    } else {
      this.act(() => this.engine.start(at));
    }
  }

  /** "Test" buttons in Settings: plays exactly what the user would hear. */
  async testSignal(which: 'focusEnd' | 'breakEnd'): Promise<void> {
    const s = this.store.getState().settings;
    const sound = which === 'focusEnd' ? s.focusEndSound : s.breakEndSound;
    await this.platform.sound.play(sound, s.signalVolume).catch(() => undefined);
    if (s.voiceAnnouncements) {
      await this.platform.sound
        .say(which === 'focusEnd' ? t('runtime.speech.focusDone') : t('runtime.speech.breakDone'), s.signalVolume)
        .catch(() => undefined);
    }
  }

  private act(fn: () => void): void {
    fn();
    this.tick();
  }

  tick(): void {
    this.engine.tick();
    this.calendar.refreshIfStale();
    const snap = this.engine.getSnapshot();
    const key = `${snap.kind}|${snap.status}|${Math.ceil(snap.remainingMs / 1000)}|${snap.focusCountInCycle}|${snap.plannedSeconds}|${snap.cycleGoal}|${snap.blockGoal}`;
    if (key === this.lastTick) return;
    this.lastTick = key;
    this.store.setState({ snapshot: snap });
    this.faceDown.timerChanged();
    void this.updateTray(snap.status, snap.remainingMs);
    this.pushIsland();
  }

  private async updateTray(status: string, remainingMs: number): Promise<void> {
    const show = this.device.settings.showTimerInMenuBar && status !== 'idle';
    const title = show ? ` ${formatClock(remainingMs / 1000)}${status === 'paused' ? ' ⏸' : ''}` : null;
    await this.platform.tray.setTitle(title).catch(() => undefined);
  }

  private persistEngine(): void {
    void writeJson(this.platform.kv, ENGINE_KEY, this.engine.serialize()).catch(() => undefined);
    this.tick();
  }

  private saveRecord(r: SessionRecord): void {
    this.local.saveLocal(r);
    void this.calendar.logSession(r);
  }

  // ---- settings ----------------------------------------------------------

  async updateSettings(patch: Partial<Settings>): Promise<void> {
    const current = this.mergedSettings();
    const next = { ...current, ...patch };

    const nextShared = sanitizeShared(next);
    if (JSON.stringify(nextShared) !== JSON.stringify(this.shared)) {
      const intervalChanged = nextShared.syncIntervalMinutes !== this.shared.syncIntervalMinutes;
      this.local.setShared(nextShared, Date.now(), true);
      this.engine.onSettingsChanged();
      if (intervalChanged) this.scheduler.reschedule();
      this.scheduler.notifyChange();
    }

    const nextDevice = sanitizeDevice(next);
    if (JSON.stringify(nextDevice) !== JSON.stringify(this.device.settings)) {
      this.device = { ...this.device, settings: nextDevice };
      await writeJson(this.platform.kv, DEVICE_KEY, this.device);
    }
    this.store.setState({ settings: this.mergedSettings(), snapshot: this.engine.getSnapshot() });
    this.applyLanguage();
    if (nextDevice.hideMenuBarIconWithNotch !== current.hideMenuBarIconWithNotch) {
      await this.platform.tray.setHiddenWithNotch(nextDevice.hideMenuBarIconWithNotch).catch(() => undefined);
    }
    if (nextDevice.islandMode !== current.islandMode) await this.configureIsland();
    const obsChanged =
      nextDevice.obsidianEnabled !== current.obsidianEnabled ||
      nextDevice.obsidianVaultPath !== current.obsidianVaultPath ||
      nextDevice.obsidianFolder !== current.obsidianFolder;
    if (obsChanged) {
      // A different vault or folder gets the whole history; switching off stops tracking.
      this.local.setObsidianTracking(false);
      if (this.obsidianConfigured) {
        this.local.setObsidianTracking(true);
        void this.syncObsidian();
      }
      this.refreshObsidianView();
    }
    if (calendarKey(nextDevice) !== calendarKey(current)) void this.calendar.refresh();
    await this.applyMusicSettings(current, nextDevice);
    await this.soundscape.choose(current, nextDevice, this.focusRunning).catch(() => undefined);
    if (this.platform.features.faceDown) await this.faceDown.setEnabled(nextDevice.faceDownFocus);
    if (nextDevice.menuBarClick !== current.menuBarClick) await this.platform.tray.setClickMode(nextDevice.menuBarClick).catch(() => undefined);
    if (nextDevice.showInDock !== current.showInDock) await this.platform.app.setDockVisible(nextDevice.showInDock).catch(() => undefined);
    this.pushIsland();
  }

  // ---- phone ---------------------------------------------------------------

  /** Silence notifications while you focus. The first time it opens the system settings to allow it. */
  setSilence = (on: boolean): void => void this.silence.set(on);

  /** The block that just ended is what the phone's summary shows. */
  private trackFinishedBlock(): () => void {
    return this.engine.subscribe((e) => {
      if (e.type === 'phaseStarted' && e.snapshot.kind === 'focus') this.closeSummary();
      if (e.type === 'phaseEnded' && e.reason === 'completed' && e.record?.kind === 'focus') this.store.setState({ finished: e.record });
    });
  }

  closeSummary = (): void => this.store.setState({ finished: null });

  /** Brings the tab bar back while this phase fills the screen. */
  showMenu = (): void => this.store.setState((s) => ({ menuFor: s.snapshot.sessionId }));

  // ---- calendar ----------------------------------------------------------

  /** Settings > Calendar switch: asks macOS for permission if needed, then turns the feature on. */
  async enableCalendar(): Promise<ActionResult> {
    const r = await this.calendar.enable();
    if (!r.ok) return r;
    await this.updateSettings({ calendarEnabled: true });
    return { ok: true };
  }

  async disableCalendar(): Promise<void> {
    await this.updateSettings({ calendarEnabled: false });
  }

  refreshCalendar = (): void => void this.calendar.refresh();

  /** Asks the launcher to add a home-screen widget (phones). false = it could not be asked. */
  pinWidget(kind: 'timer' | 'today' | 'dashboard'): Promise<boolean> {
    return this.platform.widgets.pin(kind).catch(() => false);
  }

  // ---- focus music -------------------------------------------------------

  private get focusRunning(): boolean {
    const snap = this.engine.getSnapshot();
    return snap.kind === 'focus' && snap.status === 'running';
  }

  /** Settings changed: stop music that is no longer wanted, follow the volume slider. */
  private async applyMusicSettings(before: DeviceSettings, after: DeviceSettings): Promise<void> {
    const gone = before.focusMusicEnabled && !after.focusMusicEnabled;
    const switched = before.focusMusicUrl !== after.focusMusicUrl && !this.focusRunning && this.store.getState().music !== null;
    if (gone || switched) {
      await this.platform.player.stop().catch(() => undefined);
      this.store.setState({ music: null });
      return;
    }
    if (before.focusMusicVolume !== after.focusMusicVolume && this.store.getState().music) {
      await this.platform.player.setVolume(after.focusMusicVolume).catch(() => undefined);
    }
  }

  /** "Try it" button in Settings: plays the saved link now so a bad link shows up at once. */
  async testMusic(): Promise<void> {
    const d = this.device.settings;
    const src = parseYouTubeLink(d.focusMusicUrl);
    if (!src) {
      this.store.setState({ music: { state: 'error', message: t('runtime.music.notYoutube') } });
      return;
    }
    this.store.setState({ music: { state: 'loading' } });
    try {
      await this.platform.player.start(src, d.focusMusicVolume);
    } catch (e) {
      this.store.setState({ music: { state: 'error', message: e instanceof Error ? e.message : String(e) } });
    }
  }

  /** Pause or resume the music from the popover, the island or Settings. Keeps the track. */
  async toggleMusic(): Promise<void> {
    const m = this.store.getState().music;
    if (!m) return;
    if (m.state === 'playing' || m.state === 'loading') {
      this.store.setState({ music: { ...m, state: 'paused' } });
      this.pushIsland();
      await this.platform.player.pause().catch(() => undefined);
      return;
    }
    if (m.state !== 'paused') return;
    const d = this.device.settings;
    const src = parseYouTubeLink(d.focusMusicUrl);
    if (!src) return;
    this.store.setState({ music: { ...m, state: 'loading' } });
    this.pushIsland();
    try {
      await this.platform.player.start(src, d.focusMusicVolume);
    } catch (e) {
      this.store.setState({ music: { state: 'error', message: e instanceof Error ? e.message : String(e) } });
      this.pushIsland();
    }
  }

  /**
   * Stops the music completely, at any time, also during a focus block. It stays off until the next
   * focus block starts it again (or you press play in a preview).
   */
  async stopMusic(): Promise<void> {
    this.focusEnv.forgetMusic();
    await this.platform.player.stop().catch(() => undefined);
    this.store.setState({ music: null });
    this.pushIsland();
  }

  // ---- island ------------------------------------------------------------

  private async configureIsland(): Promise<void> {
    const status = await this.platform.island.configure(this.device.settings.islandMode).catch(() => 'unavailable' as const);
    this.store.setState({ island: status });
    this.lastIsland = '';
    this.pushIsland();
  }

  /** Sends the island its state, only when something it shows has changed. */
  private pushIsland(): void {
    // Sent even with the island off: the menu-bar popover shows the same summary.
    const s = this.store.getState();
    const qid = s.quote.id;
    const now = this.clock.now();
    const next = s.settings.calendarEnabled && s.settings.calendarShowNext ? nextEvent(s.calendar.events, now) : null;
    const state = buildIslandState(
      this.engine.getSnapshot(), s.settings, s.records, now,
      { id: qid, liked: isLiked(s.likes, qid) },
      next ? { title: next.title, startsAt: next.startsAt, endsAt: next.endsAt } : null,
      s.music && s.music.state !== 'error'
        ? s.music.ad === true
          // An ad's position and length are not the music's: show no bar (it would seek the ad).
          ? { state: s.music.state, title: s.music.title ?? '', position: null, duration: null, silent: false, ad: true }
          : { state: s.music.state, title: s.music.title ?? '', position: s.music.position ?? null, duration: s.music.duration ?? null, silent: s.music.silent === true }
        : null,
    );
    const key = JSON.stringify(state);
    if (key === this.lastIsland) return;
    this.lastIsland = key;
    void this.platform.island.update(state).catch(() => undefined);
  }

  // ---- profile & Notion --------------------------------------------------

  async createProfile(title: string): Promise<ActionResult> {
    const clean = title.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (clean.length === 0) return { ok: false, message: t('runtime.profile.needName') };
    const profile: Profile = {
      title: clean,
      deviceId: this.device.deviceId,
      notionPageUrl: '',
      notionPageId: '',
      sessionsDbId: '',
      settingsDbId: '',
      createdAt: Date.now(),
    };
    await this.saveProfile(profile);
    return { ok: true };
  }

  async renameProfile(title: string): Promise<void> {
    const p = this.store.getState().profile;
    const clean = title.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!p || clean.length === 0) return;
    await this.saveProfile({ ...p, title: clean });
  }

  async connectNotion(input: { pageUrl: string; token: string }): Promise<ActionResult> {
    const profile = this.store.getState().profile;
    if (!profile) return { ok: false, message: t('runtime.notion.needProfile') };

    const pageId = parseNotionPageId(input.pageUrl);
    if (!pageId) {
      return { ok: false, message: t('runtime.notion.badLink') };
    }
    const newToken = input.token.trim();
    const hadToken = this.store.getState().hasToken;
    if (newToken.length === 0 && !hadToken) {
      return { ok: false, message: t('runtime.notion.needToken') };
    }

    try {
      if (newToken.length > 0) await this.platform.secrets.set(newToken);
      const api = new NotionApi({ http: this.platform.http, getToken: () => this.platform.secrets.get() });
      const dbs = await ensureDatabases(api, pageId);

      if (profile.notionPageId && profile.notionPageId !== pageId) this.local.resetSyncLinks();
      await this.saveProfile({ ...profile, notionPageUrl: input.pageUrl.trim(), notionPageId: pageId, ...dbs });
      this.store.setState({ hasToken: true });
      this.scheduler.reschedule();
      void this.syncNow();
      return { ok: true };
    } catch (e) {
      const failure = classify(e);
      if (failure.kind === 'auth' && newToken.length > 0) {
        await this.platform.secrets.remove().catch(() => undefined);
        this.store.setState({ hasToken: false });
      } else if (newToken.length > 0) {
        this.store.setState({ hasToken: true });
      }
      return { ok: false, message: failure.message };
    }
  }

  async disconnectNotion(): Promise<void> {
    const profile = this.store.getState().profile;
    if (!profile) return;
    await this.platform.secrets.remove().catch(() => undefined);
    await this.saveProfile({ ...profile, notionPageUrl: '', notionPageId: '', sessionsDbId: '', settingsDbId: '' });
    this.local.resetSyncLinks();
    this.store.setState({ hasToken: false, sync: { status: 'idle', lastSyncAt: null, message: null, pending: 0 } });
    this.refreshSyncView();
  }

  /** Syncs every backend that is set up: Notion and/or the Obsidian vault. */
  async syncNow(): Promise<void> {
    await Promise.all([this.syncNotion(), this.syncObsidian()]);
  }

  async syncNotion(): Promise<void> {
    if (!this.isConnected) return;
    this.store.setState((s) => ({ sync: { ...s.sync, status: 'syncing', message: null } }));
    const res = await this.sync.syncNow();
    this.refreshSyncView(res.ok ? { status: 'ok', message: null } : { status: 'error', message: res.failure?.message ?? t('runtime.sync.failed') });
  }

  async syncObsidian(): Promise<void> {
    if (!this.obsidianConfigured) return;
    this.store.setState((s) => ({ obsidian: { ...s.obsidian, status: 'syncing', message: null } }));
    const res = await this.obsidian.syncNow();
    this.refreshObsidianView(res.ok ? { status: 'ok', message: null } : { status: 'error', message: res.failure?.message ?? t('runtime.obsidian.failedShort') });
  }

  /** Native folder chooser, then switches Obsidian sync on for that vault. */
  async chooseVault(): Promise<ActionResult> {
    const picked = await this.platform.pickFolder().catch(() => null);
    if (!picked) return { ok: false, message: t('runtime.vault.noFolder') };
    const status = await this.platform.vault.check(picked).catch(() => null);
    if (!status || !status.exists || !status.isDir) return { ok: false, message: t('runtime.vault.badFolder') };
    await this.updateSettings({ obsidianVaultPath: picked, obsidianEnabled: true });
    return { ok: true };
  }

  private refreshObsidianView(over: { status: AppState['obsidian']['status']; message: string | null } | null = null): void {
    const snap = this.local.snapshot;
    this.store.setState((s) => ({
      obsidian: {
        status: over?.status ?? (s.obsidian.status === 'syncing' ? 'syncing' : s.obsidian.status),
        message: over ? over.message : s.obsidian.message,
        lastSyncAt: snap.lastObsidianSyncAt,
        pending: snap.obsidianTracking ? snap.obsidianDirty.length + (snap.obsidianLikesDirty ? 1 : 0) : 0,
      },
    }));
  }

  // ---- quotes ----------------------------------------------------------------

  /** A break ran to its end: show a fresh quote (card and/or full screen), as configured. */
  private async afterBreak(): Promise<boolean> {
    const mode = this.store.getState().settings.quotesAfterBreak;
    if (mode === 'off') return false;
    const q = this.pickNewQuote();
    if (mode === 'screen') {
      const s = this.store.getState().settings;
      const snap = this.engine.getSnapshot();
      let shown = true;
      await this.platform.overlay
        .show({
          kind: 'quote',
          // The quote screen has no timer: it stays until the user starts focusing or closes it.
          endsAt: this.clock.now(),
          allowSkip: false,
          nextLabel: t('phase.focus'),
          theme: s.theme,
          lang: getActiveLanguage(),
          quoteId: q.id,
          liked: isLiked(this.store.getState().likes, q.id),
          blockGoal: snap.blockGoal,
          cycleGoal: snap.cycleGoal,
        })
        .catch(() => {
          shown = false;
        });
      return shown;
    }
    return false;
  }

  private pickNewQuote() {
    const q = pickQuote(this.local.snapshot.recentQuotes);
    this.local.rememberQuote(q.id);
    this.store.setState({ quote: { id: q.id } });
    this.lastIsland = '';
    this.pushIsland();
    return q;
  }

  /** "Another quote" on the Focus screen. */
  newQuote = (): void => void this.pickNewQuote();

  dismissQuote = (): void => {
    this.store.setState({ quote: { id: null } });
    this.pushIsland();
  };

  /** Heart on a quote. Without an id it acts on the quote currently shown. */
  toggleLike = (id?: string): void => {
    const target = id ?? this.store.getState().quote.id;
    if (!quoteById(target)) return;
    const now = this.clock.now();
    this.local.setQuoteLike(target as string, !isLiked(this.local.snapshot.quoteLikes, target), now);
  };

  private async saveProfile(profile: Profile): Promise<void> {
    await writeJson(this.platform.kv, PROFILE_KEY, profile);
    this.store.setState({ profile });
  }

  private refreshSyncView(over: { status: AppState['sync']['status']; message: string | null } | null = null): void {
    const snap = this.local.snapshot;
    const pending = snap.dirty.length + (snap.shared.dirty ? 1 : 0) + (snap.quoteLikesDirty ? 1 : 0) + (snap.todosDirty ? 1 : 0);
    this.store.setState((s) => ({
      sync: {
        status: over?.status ?? (s.sync.status === 'syncing' ? 'syncing' : s.sync.status),
        message: over ? over.message : s.sync.message,
        lastSyncAt: snap.lastSyncAt,
        pending,
      },
    }));
  }

  /** The language the app shows now: the setting, or the device language for "system". */
  private applyLanguage(): void {
    const lang = resolveLanguage(this.mergedSettings().language, deviceLocales());
    setActiveLanguage(lang);
    // The classic right-click menu is native: tell it, once per change.
    if (lang !== this.trayLanguage) {
      this.trayLanguage = lang;
      void this.platform.tray.setLanguage(lang).catch(() => undefined);
    }
  }

  /** LocalStore changed (local save or remote merge): refresh what the UI shows. */
  private onLocalChanged({ needsSync }: LocalChange): void {
    this.engine.onSettingsChanged();
    this.store.setState({
      records: this.local.allRecords(),
      settings: this.mergedSettings(),
      snapshot: this.engine.getSnapshot(),
      likes: this.local.snapshot.quoteLikes,
      todos: this.local.snapshot.todos,
    });
    this.applyLanguage();
    this.refreshSyncView();
    this.refreshObsidianView();
    if (needsSync) this.scheduler.notifyChange();
    this.pushIsland();
  }

  // ---- history -----------------------------------------------------------

  deleteSession(id: string): void {
    this.local.softDelete(id, Date.now());
  }

  // ---- misc UI -----------------------------------------------------------

  setTab = (tab: Tab): void => this.store.setState({ tab });

  dismissWarnings = (): void => this.store.setState({ warnings: [] });

  private addWarnings(w: string[]): void {
    if (w.length === 0) return;
    this.store.setState((s) => ({ warnings: [...new Set([...s.warnings, ...w])].slice(-5) }));
  }

  listRunningApps(): Promise<string[]> {
    return this.platform.focus.appsRunning();
  }

  async listShortcuts(): Promise<string[]> {
    return this.platform.focus.shortcutsList();
  }

  openNotionPage(): void {
    const p = this.store.getState().profile;
    if (p?.notionPageId) void this.platform.openNotion(p.notionPageId);
  }

  allRecords(): SessionRecord[] {
    return this.local.allRecords();
  }

  sharedSettingsForExport(): SharedSettings {
    return extractShared(this.mergedSettings());
  }
}
