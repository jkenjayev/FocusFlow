import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_GOAL_LENGTH } from '../core/goals';
import { DEFAULT_SHARED } from '../core/settings';
import { MAX_TODOS, addTodo, deleteTodo, openTodos, setTodoDone, type Todos } from '../core/todos';
import type { Profile } from '../core/types';
import { MemoryKv } from '../storage/kv';
import { LocalStore } from '../storage/localStore';
import { FakeNotion } from './fakeNotion';
import { NotionApi } from './notionApi';
import { TODOS_ROW_TITLE } from './notionSchema';
import { ensureDatabases } from './notionSetup';
import { SyncEngine } from './syncEngine';

const PAGE = 'page-root';
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

async function makeDevice(http: FakeNotion, deviceId: string) {
  const api = new NotionApi({ http, getToken: async () => 'test-token', sleep: async () => {}, minIntervalMs: 0 });
  const dbs = await ensureDatabases(api, PAGE);
  const profile: Profile = { title: 'Alex', deviceId, notionPageUrl: '', notionPageId: PAGE, ...dbs, createdAt: 0 };
  const store = await LocalStore.open(new MemoryKv());
  const sync = new SyncEngine({ api, store, getProfile: () => profile, now: () => 10_000 });
  const edit = (fn: (t: Todos) => Todos) => store.setTodos(fn(store.snapshot.todos));
  const add = (n: number, text: string, now: number) => edit((t) => {
    const r = addTodo(t, uid(n), text, now);
    if (!r.ok) throw new Error(r.reason);
    return r.todos;
  });
  const texts = () => openTodos(store.snapshot.todos).map((x) => x.text);
  const rows = () => http.rows(profile.settingsDbId).filter((r) => r.properties.Name.title[0].plain_text === TODOS_ROW_TITLE);
  return { store, sync, edit, add, texts, rows };
}

describe('to-do checklist in Notion', () => {
  let notion: FakeNotion;
  beforeEach(() => {
    notion = new FakeNotion();
    notion.share(PAGE);
  });

  it('items added on two devices end up on both, in one row', async () => {
    const mac = await makeDevice(notion, 'A');
    const phone = await makeDevice(notion, 'B');
    mac.add(1, 'From the Mac', 100);
    phone.add(2, 'From the phone', 200);
    await mac.sync.syncNow();
    await phone.sync.syncNow();
    await mac.sync.syncNow();
    expect(mac.texts()).toEqual(['From the Mac', 'From the phone']);
    expect(phone.texts()).toEqual(mac.texts());
    expect(mac.rows()).toHaveLength(1);
    expect(mac.store.snapshot.todosDirty).toBe(false);
  });

  it('ticks and deletions travel, and a deleted item does not come back', async () => {
    const mac = await makeDevice(notion, 'A');
    const phone = await makeDevice(notion, 'B');
    mac.add(1, 'One', 100);
    mac.add(2, 'Two', 101);
    await mac.sync.syncNow();
    await phone.sync.syncNow();
    phone.edit((t) => deleteTodo(setTodoDone(t, uid(1), true, 200), uid(2), 201));
    await phone.sync.syncNow();
    await mac.sync.syncNow();
    await phone.sync.syncNow();
    expect(mac.texts()).toEqual([]);
    expect(mac.store.snapshot.todos[uid(1)]?.done).toBe(true);
    expect(phone.store.snapshot.todos[uid(2)]?.deleted).toBe(true);
  });

  it('writes nothing when nothing changed', async () => {
    const mac = await makeDevice(notion, 'A');
    mac.add(1, 'One', 100);
    await mac.sync.syncNow();
    notion.log.length = 0;
    await mac.sync.syncNow();
    expect(notion.log.filter((l) => !l.path.endsWith('/query'))).toHaveLength(0);
  });

  it('is written again after its row is deleted in Notion', async () => {
    const mac = await makeDevice(notion, 'A');
    mac.add(1, 'One', 100);
    await mac.sync.syncNow();
    notion.archiveRow(mac.rows()[0]!.id);
    const res = await mac.sync.syncNow();
    expect(res.ok).toBe(true);
    expect(mac.rows()).toHaveLength(1);
  });

  it('survives a broken cell: nothing is lost locally', async () => {
    const mac = await makeDevice(notion, 'A');
    mac.add(1, 'One', 100);
    await mac.sync.syncNow();
    mac.rows()[0]!.properties.Data = { rich_text: [{ plain_text: '{oops' }] };
    expect((await mac.sync.syncNow()).ok).toBe(true);
    expect(mac.texts()).toEqual(['One']);
  });

  it('the largest possible list from two full devices fits Notion limits and reads back whole', async () => {
    const mac = await makeDevice(notion, 'A');
    const phone = await makeDevice(notion, 'B');
    const long = (n: number) => `${String(n).padStart(4, '0')}${'"'.repeat(MAX_GOAL_LENGTH - 4)}`; // quotes double in JSON
    for (let i = 0; i < MAX_TODOS; i++) {
      mac.add(i, long(i), 1_700_000_000_000 + i);
      phone.add(1000 + i, long(1000 + i), 1_700_000_000_000 + i);
    }
    await mac.sync.syncNow();
    await phone.sync.syncNow();
    const cell = phone.rows()[0]!.properties.Data.rich_text as Array<{ plain_text: string }>;
    expect(cell.length).toBeLessThanOrEqual(100);
    expect(cell.every((x) => x.plain_text.length <= 2000)).toBe(true);
    await mac.sync.syncNow();
    expect(mac.texts()).toHaveLength(MAX_TODOS * 2);
  });

  it('is never mistaken for the settings or liked-quotes row', async () => {
    const mac = await makeDevice(notion, 'A');
    mac.add(1, 'One', 100);
    mac.store.setQuoteLike('q001', true, 100);
    mac.store.setShared({ ...DEFAULT_SHARED, focusMinutes: 50 }, 900_000, true);
    await mac.sync.syncNow();
    const phone = await makeDevice(notion, 'B');
    await phone.sync.syncNow();
    expect(phone.texts()).toEqual(['One']);
    expect(phone.store.snapshot.quoteLikes).toEqual({ q001: 100 });
    expect(phone.store.snapshot.shared.value.focusMinutes).toBe(50);
  });
});
