import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { record } from '../core/testUtils';
import { recordToProperties } from '../sync/notionSchema';
import { createAppStore } from '../state/appStore';
import { AppController } from './controller';
import { fakePlatform, type FakeEnv } from './testPlatform';

const PAGE_URL = 'https://www.notion.so/My-Focus-1429989fe8ac4effbc8f57f56486db54';
const SECOND = 1000;

/** When the app syncs by itself: after a change, never because of its own syncing. */
describe('automatic sync', () => {
  let env: FakeEnv;
  let c: AppController;
  let store: ReturnType<typeof createAppStore>;
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  const slowNotion = (ms: number) => {
    const fast = env.notion.request.bind(env.notion);
    env.notion.request = async (req) => {
      const res = await fast(req);
      await new Promise((r) => setTimeout(r, ms));
      return res;
    };
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    env = fakePlatform();
    env.notion.share('1429989f-e8ac-4eff-bc8f-57f56486db54');
    store = createAppStore();
    c = await AppController.create(env.platform, store);
    await c.createProfile('Me');
    const connected = c.connectNotion({ pageUrl: PAGE_URL, token: env.notion.token });
    await wait(30 * SECOND);
    expect(await connected).toEqual({ ok: true });
    env.notion.log.length = 0;
  });

  afterEach(() => {
    c.dispose();
    vi.useRealTimers();
  });

  it('is silent while nothing changes', async () => {
    await wait(300 * SECOND);
    expect(env.notion.log).toHaveLength(0);
  });

  it('is silent with Obsidian on as well', async () => {
    await c.chooseVault();
    await wait(30 * SECOND);
    env.notion.log.length = 0;
    const lastSync = store.getState().obsidian.lastSyncAt;
    await wait(300 * SECOND);
    expect(env.notion.log).toHaveLength(0);
    expect(store.getState().obsidian.lastSyncAt).toBe(lastSync);
  });

  it.each<[string, () => unknown]>([
    ['a finished session', () => { c.start(); c.skip(); c.start(); vi.setSystemTime(Date.now() + 60_000); c.startBreak(); }],
    ['a liked quote', () => c.toggleLike('q001')],
    ['a to-do item', () => c.todos.add('Grammar')],
    ['a shared setting', () => c.updateSettings({ focusMinutes: 40 })],
  ])('%s goes to Notion by itself, then it is quiet again', async (_name, change) => {
    await change();
    await wait(30 * SECOND);
    expect(env.notion.log.some((l) => l.method === 'PATCH' || l.path === '/pages')).toBe(true);
    expect(store.getState().sync).toMatchObject({ status: 'ok', pending: 0 });
    env.notion.log.length = 0;
    await wait(120 * SECOND);
    expect(env.notion.log).toHaveLength(0);
  });

  it('a change made while a sync is running is not left behind', async () => {
    slowNotion(5 * SECOND); // slower than the wait after a change
    c.todos.add('Grammar');
    const pushing = () => env.notion.log.some((l) => l.path === '/pages');
    for (let i = 0; i < 120 && !pushing(); i++) await wait(SECOND);
    expect(pushing()).toBe(true); // the last step of this run: likes were already dealt with
    c.toggleLike('q001');
    await wait(200 * SECOND);
    expect(store.getState().sync.pending).toBe(0);
  });

  it('a session that arrives from Notion goes on to the Obsidian vault', async () => {
    await c.chooseVault();
    await wait(30 * SECOND);
    const dbId = store.getState().profile!.sessionsDbId;
    const other = record({ id: 'from-phone', startedAt: Date.now(), blockGoal: 'Tenses' });
    const api = { method: 'POST' as const, url: 'https://api.notion.com/v1/pages', headers: { Authorization: `Bearer ${env.notion.token}` } };
    await env.notion.request({ ...api, body: JSON.stringify({ parent: { database_id: dbId }, properties: recordToProperties(other) }) });
    slowNotion(SECOND); // the vault's part of this sync is over before the session arrives
    void c.syncNow();
    await wait(60 * SECOND);
    expect(store.getState().records.some((r) => r.id === 'from-phone')).toBe(true);
    expect(store.getState().obsidian.pending).toBe(0);
  });
});
