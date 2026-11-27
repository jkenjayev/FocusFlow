import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  invoke: vi.fn(async (_cmd: string, _args?: unknown): Promise<unknown> => null),
  sendNotification: vi.fn(),
  cancel: vi.fn(async () => undefined),
  removeActive: vi.fn(async () => undefined),
  createChannel: vi.fn(async () => undefined),
  isPermissionGranted: vi.fn(async () => true),
  requestPermission: vi.fn(async () => 'granted'),
  openUrl: vi.fn(async () => undefined),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: h.invoke }));
vi.mock('@tauri-apps/plugin-notification', () => ({
  Importance: { High: 4, Low: 2 },
  Schedule: { at: (date: Date, repeating?: boolean, allowWhileIdle?: boolean) => ({ at: { date, repeating, allowWhileIdle } }) },
  sendNotification: h.sendNotification,
  cancel: h.cancel,
  removeActive: h.removeActive,
  createChannel: h.createChannel,
  isPermissionGranted: h.isPermissionGranted,
  requestPermission: h.requestPermission,
}));
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: h.openUrl }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: vi.fn() }));

import { ALERT_ID, CHANNEL_ALERTS, CHANNEL_TIMER, ONGOING_ID, createAndroidPlatform } from './android';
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
    expect(p.features).toEqual({ desktopShell: false, focusControl: false, obsidian: false, backgroundAlerts: true, mobileLayout: true });
  });

  it('desktop-only features are harmless no-ops', async () => {
    const p = createAndroidPlatform();
    await expect(p.focus.dndEnable('a', 'b')).resolves.toBeUndefined();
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

  it('schedule: the OS alert at the end time (allowed while idle) plus a quiet ongoing notice', async () => {
    const p = createAndroidPlatform();
    const at = new Date(2026, 2, 15, 10, 25).getTime();
    await p.notifier.schedule(at, 'Focus session complete', 'Time for a break.');
    expect(h.createChannel).toHaveBeenCalledTimes(2);
    const calls = h.sendNotification.mock.calls.map((c) => c[0] as Record<string, any>);
    const alert = calls.find((c) => c.id === ALERT_ID)!;
    expect(alert).toMatchObject({ title: 'Focus session complete', channelId: CHANNEL_ALERTS });
    expect(alert.schedule.at.date.getTime()).toBe(at);
    expect(alert.schedule.at.allowWhileIdle).toBe(true);
    const ongoing = calls.find((c) => c.id === ONGOING_ID)!;
    expect(ongoing).toMatchObject({ ongoing: true, autoCancel: false, channelId: CHANNEL_TIMER });
    expect(ongoing.body).toMatch(/^Ends at /);
  });

  it('cancelScheduled removes exactly our two notifications', async () => {
    const p = createAndroidPlatform();
    await p.notifier.cancelScheduled();
    expect(h.cancel).toHaveBeenCalledWith([ALERT_ID]);
    expect(h.removeActive).toHaveBeenCalledWith([{ id: ONGOING_ID }]);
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
