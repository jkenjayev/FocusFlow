import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  invoke: vi.fn(async (_cmd: string, _args?: unknown): Promise<unknown> => null),
  sendNotification: vi.fn(),
  cancel: vi.fn(async () => undefined),
  createChannel: vi.fn(async () => undefined),
  isPermissionGranted: vi.fn(async () => true),
  requestPermission: vi.fn(async () => 'granted'),
  openUrl: vi.fn(async () => undefined),
  addPluginListener: vi.fn(async (_plugin: string, _event: string, _cb: (e: unknown) => void) => ({ unregister: vi.fn() })),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: h.invoke, addPluginListener: h.addPluginListener }));
vi.mock('@tauri-apps/plugin-notification', () => ({
  Importance: { High: 4, Low: 2 },
  Schedule: { at: (date: Date, repeating?: boolean, allowWhileIdle?: boolean) => ({ at: { date, repeating, allowWhileIdle } }) },
  sendNotification: h.sendNotification,
  cancel: h.cancel,
  createChannel: h.createChannel,
  isPermissionGranted: h.isPermissionGranted,
  requestPermission: h.requestPermission,
}));
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: h.openUrl }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: vi.fn() }));

import { ALERT_ID, ALLOWED_ACTIONS, CHANNEL_ALERTS, applySafeArea, createAndroidPlatform, timerShowArgs } from './android';
import { isAndroid } from './index';

beforeEach(() => {
  vi.clearAllMocks();
  h.isPermissionGranted.mockResolvedValue(true);
  h.invoke.mockResolvedValue(null);
});

describe('Android platform', () => {
  it('reports a phone: no desktop shell, no focus control, no Obsidian, background alerts on', () => {
    const p = createAndroidPlatform();
    expect(p.name).toBe('android');
    expect(p.features).toEqual({ desktopShell: false, focusControl: false, obsidian: false, backgroundAlerts: true, mobileLayout: true, calendar: false, faceDown: true, ambience: true });
  });

  it('feeds the app summary to the home-screen widgets and can ask the launcher to add one', async () => {
    const p = createAndroidPlatform();
    const state = { kind: 'focus', status: 'running' } as unknown as Parameters<typeof p.island.update>[0];
    await p.island.update(state);
    expect(h.invoke).toHaveBeenCalledWith('plugin:timer|widget', { state: JSON.stringify(state) });
    h.invoke.mockResolvedValueOnce({ requested: true });
    await expect(p.widgets.pin('today')).resolves.toBe(true);
    expect(h.invoke).toHaveBeenLastCalledWith('plugin:timer|pinWidget', { kind: 'today' });
    h.invoke.mockResolvedValueOnce({ requested: true });
    await expect(p.widgets.pin('dashboard')).resolves.toBe(true);
    expect(h.invoke).toHaveBeenLastCalledWith('plugin:timer|pinWidget', { kind: 'dashboard' });
    h.invoke.mockResolvedValueOnce({ requested: false });
    await expect(p.widgets.pin('timer')).resolves.toBe(false);
    h.invoke.mockRejectedValueOnce(new Error('no launcher'));
    await expect(p.widgets.pin('timer')).resolves.toBe(false);
    expect(p.widgets.available).toBe(true);
  });

  it('a failing widget update never breaks the app', async () => {
    const p = createAndroidPlatform();
    h.invoke.mockRejectedValueOnce(new Error('plugin missing'));
    await expect(p.island.update({} as never)).resolves.toBeUndefined();
  });

  it('desktop-only features are harmless no-ops', async () => {
    const p = createAndroidPlatform();
    await expect(p.focus.mediaPause()).resolves.toEqual([]);
    await expect(p.focus.appsHide(['x'], false)).resolves.toBe(0);
    await expect(p.island.configure('always')).resolves.toBe('unavailable');
    await expect(p.pickFolder()).resolves.toBeNull();
    await p.overlay.show({ kind: 'shortBreak', endsAt: 1, allowSkip: true, nextLabel: 'x', theme: 'aurora' });
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('storage and the Notion token go through the native commands (token never leaves the secure command)', async () => {
    const p = createAndroidPlatform();
    h.invoke.mockResolvedValueOnce('{"a":1}');
    expect(await p.kv.get('data.json')).toBe('{"a":1}');
    await p.kv.set('data.json', 'x');
    await p.kv.remove('data.json');
    await p.secrets.set('ntn_abc');
    await p.secrets.get();
    await p.secrets.remove();
    expect(h.invoke.mock.calls.map((c) => c[0])).toEqual(['storage_get', 'storage_set', 'storage_remove', 'secret_set', 'secret_get', 'secret_delete']);
  });

  it('schedule: the OS posts the alert at the end time even while idle (and nothing else)', async () => {
    const p = createAndroidPlatform();
    const at = new Date(2026, 2, 15, 10, 25).getTime();
    await p.notifier.schedule(at, 'Focus session complete', 'Time for a break.');
    expect(h.createChannel).toHaveBeenCalledTimes(1);
    expect(h.sendNotification).toHaveBeenCalledTimes(1);
    const alert = h.sendNotification.mock.calls[0]![0] as Record<string, any>;
    expect(alert).toMatchObject({ id: ALERT_ID, title: 'Focus session complete', channelId: CHANNEL_ALERTS });
    expect(alert.schedule.at.date.getTime()).toBe(at);
    expect(alert.schedule.at.allowWhileIdle).toBe(true);
  });

  it('timerNotice: the live countdown goes to the native timer plugin with the end time', async () => {
    const p = createAndroidPlatform();
    await p.notifier.timerNotice({ title: 'Focus · Tenses', text: 'Time left', endsAt: 1_700_000_000_000, paused: false });
    expect(h.invoke).toHaveBeenCalledWith('plugin:timer|show', expect.objectContaining({ title: 'Focus · Tenses', text: 'Time left', endsAt: 1_700_000_000_000, paused: false }));
  });

  it('timerNotice: the Live Update goes as flat lists the Kotlin side can read', async () => {
    const p = createAndroidPlatform();
    await p.notifier.timerNotice({
      title: 'Focus', text: 'Time left', endsAt: 5, paused: false,
      live: {
        kind: 'shortBreak', theme: 'ocean', plannedSeconds: 300, remainingMs: 120_400.6,
        segments: [{ kind: 'focus', seconds: 1500 }, { kind: 'shortBreak', seconds: 299.6 }, { kind: 'focus', seconds: 0 }, { kind: 'longBreak', seconds: 900 }],
        index: 1, toggleLabel: 'Pause', skipLabel: '', locked: true,
      },
    });
    expect(h.invoke).toHaveBeenCalledWith('plugin:timer|show', {
      title: 'Focus', text: 'Time left', endsAt: 5, paused: false,
      kind: 'shortBreak', theme: 'ocean', plannedSeconds: 300, remainingMs: 120_401,
      segmentKinds: ['focus', 'shortBreak', 'focus', 'longBreak'], segmentSeconds: [1500, 300, 1, 900],
      index: 1, toggleLabel: 'Pause', skipLabel: '',
    });
  });

  it('timerShowArgs without live data: classic countdown, empty track', () => {
    expect(timerShowArgs({ title: 't', text: 'x', endsAt: null, paused: true })).toMatchObject({ endsAt: 0, segmentKinds: [], segmentSeconds: [], toggleLabel: '', skipLabel: '' });
  });

  it('applySafeArea sets the bar heights, and falls back to sane values on garbage or failure', async () => {
    const set = new Map<string, string>();
    const root = { style: { setProperty: (k: string, v: string) => void set.set(k, v) } };
    await applySafeArea(root, async () => ({ top: 36.5, bottom: 24 }));
    expect(set.get('--safe-top')).toBe('36.5px');
    expect(set.get('--safe-bottom')).toBe('24px');
    await applySafeArea(root, async () => ({ top: Number.NaN, bottom: 9999 }));
    expect(set.get('--safe-top')).toBe('28px');
    expect(set.get('--safe-bottom')).toBe('16px');
    await applySafeArea(root, () => Promise.reject(new Error('no plugin')));
    expect(set.get('--safe-top')).toBe('28px');
  });

  it('notification buttons reach the controller only for allowed actions', async () => {
    const p = createAndroidPlatform();
    const seen: string[] = [];
    await p.events.onTrayAction((id) => seen.push(id));
    const cb = h.addPluginListener.mock.calls[0]![2] as (e: unknown) => void;
    cb({ id: 'toggle' });
    cb({ id: 'skip' });
    cb({ id: 'settings' });
    cb({ id: 42 });
    cb(null);
    expect(seen).toEqual(['toggle', 'skip']);
    expect(ALLOWED_ACTIONS.has('redo')).toBe(false);
  });

  it('a button press carries its time (Unix ms) when the native side sends one', async () => {
    const p = createAndroidPlatform();
    const seen: Array<[string, number | undefined]> = [];
    await p.events.onTrayAction((id, at) => seen.push([id, at]));
    const cb = h.addPluginListener.mock.calls[0]![2] as (e: unknown) => void;
    cb({ id: 'toggle', at: 1_800_000_000_000 });
    cb({ id: 'toggle', at: 'soon' });
    cb({ id: 'skip', at: Number.NaN });
    cb({ id: 'skip' });
    expect(seen).toEqual([['toggle', 1_800_000_000_000], ['toggle', undefined], ['skip', undefined], ['skip', undefined]]);
  });

  it('laying the phone down or picking it up reaches the app; anything malformed is ignored', async () => {
    const p = createAndroidPlatform();
    const seen: unknown[] = [];
    await p.posture.onChange((posture, at) => seen.push([posture, at]));
    expect(h.addPluginListener).toHaveBeenCalledWith('timer', 'posture', expect.any(Function));
    const cb = h.addPluginListener.mock.calls[0]![2] as (e: unknown) => void;
    for (const e of [{ posture: 'down', at: 5 }, { posture: 'up', at: 'x' }, { posture: 'sideways' }, null]) cb(e);
    expect(seen).toEqual([['down', 5], ['up', undefined]]);
    await p.posture.watch(true);
    await p.posture.hold(9);
    await p.posture.hold(null);
    expect(h.invoke.mock.calls).toEqual([['plugin:timer|watchPosture', { on: true }], ['plugin:timer|holdPosture', { until: 9 }], ['plugin:timer|holdPosture', { until: 0 }]]);
  });

  it('Do Not Disturb goes with the end of the block, and a missing permission reads like a sentence', async () => {
    const p = createAndroidPlatform();
    await p.focus.dndEnable('on', 'off', 77);
    await p.focus.dndDisable();
    expect(h.invoke.mock.calls).toEqual([['plugin:timer|silence', { on: true, until: 77 }], ['plugin:timer|silence', { on: false }]]);
    h.invoke.mockRejectedValueOnce('not allowed');
    await expect(p.focus.dndEnable('on', 'off')).rejects.toThrow('allow it in Settings first');
    h.invoke.mockResolvedValueOnce({ granted: true });
    await expect(p.silence.access()).resolves.toBe('granted');
    h.invoke.mockResolvedValueOnce({ granted: false });
    await expect(p.silence.access()).resolves.toBe('needed');
  });

  it('iOS has no motion sensor part and no Do Not Disturb, and never calls the missing commands', async () => {
    const p = createAndroidPlatform('ios');
    expect(p.features).toMatchObject({ faceDown: false, ambience: true });
    await p.posture.watch(true);
    await p.focus.dndEnable('on', 'off', 1);
    await expect(p.silence.access()).resolves.toBe('unavailable');
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('iOS uses the same phone platform under its own name, without Android channels', async () => {
    const p = createAndroidPlatform('ios');
    expect(p.name).toBe('ios');
    expect(p.features.mobileLayout).toBe(true);
    await p.notifier.notify('Done', 'Take a break');
    expect(h.createChannel).not.toHaveBeenCalled();
  });

  it('timerNotice: a paused timer is sent without an end time so the system stops counting', async () => {
    const p = createAndroidPlatform();
    await p.notifier.timerNotice({ title: 'Focus · paused', text: '22:22 left', endsAt: null, paused: true });
    expect(h.invoke).toHaveBeenCalledWith('plugin:timer|show', expect.objectContaining({ title: 'Focus · paused', text: '22:22 left', endsAt: 0, paused: true }));
  });

  it('timerNotice(null) removes the notice, and a failure of the native plugin never throws', async () => {
    const p = createAndroidPlatform();
    h.invoke.mockRejectedValueOnce(new Error('plugin missing'));
    await expect(p.notifier.timerNotice(null)).resolves.toBeUndefined();
    expect(h.invoke).toHaveBeenCalledWith('plugin:timer|hide');
    h.invoke.mockRejectedValueOnce(new Error('plugin missing'));
    await expect(p.notifier.timerNotice({ title: 't', text: 'x', endsAt: 5, paused: false })).resolves.toBeUndefined();
  });

  it('no countdown notice without notification permission', async () => {
    h.isPermissionGranted.mockResolvedValue(false);
    h.requestPermission.mockResolvedValue('denied');
    const p = createAndroidPlatform();
    await p.notifier.timerNotice({ title: 't', text: 'x', endsAt: 5, paused: false });
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('cancelScheduled removes exactly the scheduled alert', async () => {
    const p = createAndroidPlatform();
    await p.notifier.cancelScheduled();
    expect(h.cancel).toHaveBeenCalledWith([ALERT_ID]);
  });

  it('without notification permission nothing is posted and the user is asked once per call', async () => {
    h.isPermissionGranted.mockResolvedValue(false);
    h.requestPermission.mockResolvedValue('denied');
    const p = createAndroidPlatform();
    await p.notifier.notify('t', 'b');
    await p.notifier.schedule(Date.now() + 1000, 't', 'b');
    expect(h.sendNotification).not.toHaveBeenCalled();
    expect(h.requestPermission).toHaveBeenCalled();
  });

  it('an immediate notification uses the alert channel', async () => {
    const p = createAndroidPlatform();
    await p.notifier.notify('Break is over', 'Ready?');
    expect(h.sendNotification).toHaveBeenCalledWith({ title: 'Break is over', body: 'Ready?', channelId: CHANNEL_ALERTS });
  });

  it('opens the Notion page in the browser', async () => {
    const p = createAndroidPlatform();
    await p.openNotion('1429989f-e8ac-4eff-bc8f-57f56486db54');
    expect(h.openUrl).toHaveBeenCalledWith('https://www.notion.so/1429989fe8ac4effbc8f57f56486db54');
  });

  it('detects Android from the user agent', () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit' }, configurable: true });
    expect(isAndroid()).toBe(true);
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)' }, configurable: true });
    expect(isAndroid()).toBe(false);
    if (real) Object.defineProperty(globalThis, 'navigator', real);
  });
});
