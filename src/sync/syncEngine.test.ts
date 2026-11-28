import { beforeEach, describe, expect, it } from 'vitest';
import { record } from '../core/testUtils';
import { DEFAULT_SHARED } from '../core/settings';
import type { Profile } from '../core/types';
import { LocalStore } from '../storage/localStore';
import { MemoryKv } from '../storage/kv';
import { FakeNotion } from './fakeNotion';
import { NotionApi } from './notionApi';
import { ensureDatabases } from './notionSetup';
import { P } from './notionSchema';
import { SyncEngine } from './syncEngine';

const PAGE = 'page-root';

interface Device {
  store: LocalStore;
  sync: SyncEngine;
  profile: Profile;
}

async function makeDevice(http: FakeNotion, deviceId: string, token = 'test-token'): Promise<Device> {
  const api = new NotionApi({ http, getToken: async () => token, sleep: async () => {}, minIntervalMs: 0 });
  const dbs = await ensureDatabases(api, PAGE);
  const profile: Profile = {
    title: 'Alex',
    deviceId,
    notionPageUrl: 'https://www.notion.so/x',
    notionPageId: PAGE,
    ...dbs,
    createdAt: 0,
  };
  const store = await LocalStore.open(new MemoryKv());
  let t = 10_000;
  const sync = new SyncEngine({ api, store, getProfile: () => profile, now: () => (t += 1000) });
  return { store, sync, profile };
}

describe('SyncEngine', () => {
  let notion: FakeNotion;
  beforeEach(() => {
    notion = new FakeNotion();
    notion.share(PAGE);
  });

  it('reports not_configured without a profile', async () => {
    const api = new NotionApi({ http: notion, getToken: async () => 't', sleep: async () => {} });
    const store = await LocalStore.open(new MemoryKv());
    const res = await new SyncEngine({ api, store, getProfile: () => null }).syncNow();
    expect(res).toMatchObject({ ok: false, failure: { kind: 'not_configured' } });
  });

  it('pushes new sessions to Notion and clears the outbox', async () => {
    const a = await makeDevice(notion, 'A');
    a.store.saveLocal(record({ id: 's1' }));
    a.store.saveLocal(record({ id: 's2', kind: 'shortBreak', actualSeconds: 300 }));
    const res = await a.sync.syncNow();
    expect(res.ok).toBe(true);
    expect(notion.rows(a.profile.sessionsDbId)).toHaveLength(2);
    expect(a.store.dirtyRecords()).toHaveLength(0);
  });

  it('is idempotent: syncing twice never duplicates rows', async () => {
    const a = await makeDevice(notion, 'A');
    a.store.saveLocal(record({ id: 's1' }));
    await a.sync.syncNow();
    await a.sync.syncNow();
    expect(notion.rows(a.profile.sessionsDbId)).toHaveLength(1);
  });

  it('survives a crash between "create" and saving the mapping (no duplicate)', async () => {
    const a = await makeDevice(notion, 'A');
    const r = record({ id: 'crash-1' });
    a.store.saveLocal(r);
    await a.sync.syncNow();
    // Simulate the app dying before it could persist what it learned.
    a.store.resetSyncLinks();
    await a.sync.syncNow();
    expect(notion.rows(a.profile.sessionsDbId)).toHaveLength(1);
  });

  it('a second device sees the first device data, and both converge', async () => {
    const a = await makeDevice(notion, 'A');
    const b = await makeDevice(notion, 'B');
    a.store.saveLocal(record({ id: 'a1', deviceId: 'A' }));
    b.store.saveLocal(record({ id: 'b1', deviceId: 'B', kind: 'longBreak' }));
    await a.sync.syncNow();
    await b.sync.syncNow();
    await a.sync.syncNow();
    const ids = (d: Device) => d.store.allRecords().map((r) => r.id).sort();
    expect(ids(a)).toEqual(['a1', 'b1']);
    expect(ids(b)).toEqual(['a1', 'b1']);
  });

  it('reuses the existing databases on a second device instead of creating new ones', async () => {
    await makeDevice(notion, 'A');
    const before = notion.dbs.size;
    await makeDevice(notion, 'B');
    expect(notion.dbs.size).toBe(before);
    expect(before).toBe(2);
  });

  it('propagates a deletion to another device', async () => {
    const a = await makeDevice(notion, 'A');
    const b = await makeDevice(notion, 'B');
    a.store.saveLocal(record({ id: 'x', updatedAt: 100 }));
    await a.sync.syncNow();
    await b.sync.syncNow();
    expect(b.store.allRecords()[0]?.deleted).toBe(false);
    a.store.softDelete('x', 5000);
    await a.sync.syncNow();
    await b.sync.syncNow();
    expect(b.store.allRecords()[0]?.deleted).toBe(true);
    expect(notion.rows(a.profile.sessionsDbId)).toHaveLength(1); // soft delete, row stays
  });

  it('picks up a Deleted box ticked by hand in Notion', async () => {
    const a = await makeDevice(notion, 'A');
    a.store.saveLocal(record({ id: 'x', updatedAt: 100 }));
    await a.sync.syncNow();
    const row = notion.rows(a.profile.sessionsDbId)[0]!;
    notion.setCheckbox(row.id, P.deleted, true);
    await a.sync.syncNow();
    expect(a.store.allRecords()[0]?.deleted).toBe(true);
  });

  it('last write wins on conflicting edits to the same session', async () => {
    const a = await makeDevice(notion, 'A');
    const b = await makeDevice(notion, 'B');
    a.store.saveLocal(record({ id: 'c', updatedAt: 100, deleted: false }));
    await a.sync.syncNow();
    await b.sync.syncNow();
    a.store.saveLocal({ ...a.store.snapshot.records.c!, updatedAt: 200, deleted: true });
    b.store.saveLocal({ ...b.store.snapshot.records.c!, updatedAt: 300, deleted: false, actualSeconds: 999 });
    await a.sync.syncNow();
    await b.sync.syncNow();
    await a.sync.syncNow();
    expect(a.store.snapshot.records.c).toMatchObject({ updatedAt: 300, deleted: false, actualSeconds: 999 });
    expect(b.store.snapshot.records.c).toMatchObject({ updatedAt: 300 });
  });

  it('re-creates a row the user removed from Notion if it is changed locally', async () => {
    const a = await makeDevice(notion, 'A');
    a.store.saveLocal(record({ id: 'x', updatedAt: 100 }));
    await a.sync.syncNow();
    notion.archiveRow(notion.rows(a.profile.sessionsDbId)[0]!.id);
    a.store.saveLocal({ ...a.store.snapshot.records.x!, updatedAt: 200 });
    const res = await a.sync.syncNow();
    expect(res.ok).toBe(true);
    expect(notion.rows(a.profile.sessionsDbId)).toHaveLength(1);
  });

  it('pulls more than one page of results (pagination)', async () => {
    const a = await makeDevice(notion, 'A');
    const b = await makeDevice(notion, 'B');
    for (let i = 0; i < 230; i++) a.store.saveLocal(record({ id: `bulk-${i}`, updatedAt: i + 1 }));
    await a.sync.syncNow();
    const res = await b.sync.syncNow();
    expect(res.ok).toBe(true);
    expect(b.store.allRecords()).toHaveLength(230); // 3 pages of 100/100/30
    expect(res.pulled).toBe(231); // 230 sessions + the shared settings row
  });

  it('incremental pull only asks for recent edits and still catches same-minute edits', async () => {
    const a = await makeDevice(notion, 'A');
    const b = await makeDevice(notion, 'B');
    a.store.saveLocal(record({ id: 'one' }));
    await a.sync.syncNow();
    await b.sync.syncNow();
    notion.log.length = 0;
    a.store.saveLocal(record({ id: 'two' }));
    await a.sync.syncNow();
    await b.sync.syncNow();
    const query = notion.log.find((l) => l.path.endsWith('/query') && l.body?.filter?.timestamp);
    expect(query).toBeDefined();
    expect(b.store.allRecords().map((r) => r.id).sort()).toEqual(['one', 'two']);
  });

  describe('failures', () => {
    it('stays offline-safe: data is kept queued and syncs later', async () => {
      const a = await makeDevice(notion, 'A');
      a.store.saveLocal(record({ id: 's1' }));
      notion.offline = true;
      const res = await a.sync.syncNow();
      expect(res).toMatchObject({ ok: false, failure: { kind: 'offline' } });
      expect(a.store.dirtyRecords()).toHaveLength(1);
      notion.offline = false;
      expect((await a.sync.syncNow()).ok).toBe(true);
      expect(notion.rows(a.profile.sessionsDbId)).toHaveLength(1);
    });

    it('reports a rejected token', async () => {
      const a = await makeDevice(notion, 'A', 'wrong-token').catch(() => null);
      expect(a).toBeNull(); // setup itself fails with 401 before any data moves
      const good = await makeDevice(notion, 'A');
      notion.token = 'rotated-on-server';
      const res = await good.sync.syncNow();
      expect(res).toMatchObject({ ok: false, failure: { kind: 'auth' } });
    });

    it('reports a page that is no longer shared', async () => {
      const a = await makeDevice(notion, 'A');
      a.store.saveLocal(record({ id: 's1' }));
      notion.dbs.clear(); // database vanished
      const res = await a.sync.syncNow();
      expect(res.ok).toBe(false);
      expect(res.failure?.kind).toBe('not_shared');
      expect(a.store.dirtyRecords()).toHaveLength(1);
    });

    it('does not lose a record edited while a push is in flight', async () => {
      const a = await makeDevice(notion, 'A');
      a.store.saveLocal(record({ id: 'r', updatedAt: 100 }));
      const orig = notion.request.bind(notion);
      let edited = false;
      notion.request = async (req) => {
        const res = await orig(req);
        if (!edited && req.method === 'POST' && req.url.endsWith('/pages')) {
          edited = true;
          a.store.saveLocal({ ...a.store.snapshot.records.r!, updatedAt: 200 });
        }
        return res;
      };
      await a.sync.syncNow();
      expect(a.store.dirtyRecords().map((r) => r.id)).toEqual(['r']);
      await a.sync.syncNow();
      expect(a.store.dirtyRecords()).toHaveLength(0);
    });

    it('shares one run between concurrent syncNow calls', async () => {
      const a = await makeDevice(notion, 'A');
      a.store.saveLocal(record({ id: 's1' }));
      const [r1, r2] = await Promise.all([a.sync.syncNow(), a.sync.syncNow()]);
      expect(r1).toBe(r2);
      expect(notion.rows(a.profile.sessionsDbId)).toHaveLength(1);
    });
  });

  describe('liked quotes', () => {
    it('a like on one device shows on the other', async () => {
      const a = await makeDevice(notion, 'A');
      const b = await makeDevice(notion, 'B');
      a.store.setQuoteLike('q001', true, 100);
      await a.sync.syncNow();
      await b.sync.syncNow();
      expect(b.store.snapshot.quoteLikes).toEqual({ q001: 100 });
    });

    it('an un-like on another device removes it everywhere (tombstone)', async () => {
      const a = await makeDevice(notion, 'A');
      const b = await makeDevice(notion, 'B');
      a.store.setQuoteLike('q001', true, 100);
      await a.sync.syncNow();
      await b.sync.syncNow();
      b.store.setQuoteLike('q001', false, 200);
      await b.sync.syncNow();
      await a.sync.syncNow();
      expect(a.store.snapshot.quoteLikes).toEqual({ q001: -200 });
    });

    it('likes from two devices are combined', async () => {
      const a = await makeDevice(notion, 'A');
      const b = await makeDevice(notion, 'B');
      a.store.setQuoteLike('q001', true, 100);
      b.store.setQuoteLike('q002', true, 150);
      await a.sync.syncNow();
      await b.sync.syncNow();
      await a.sync.syncNow();
      expect(a.store.snapshot.quoteLikes).toEqual({ q001: 100, q002: 150 });
      expect(b.store.snapshot.quoteLikes).toEqual({ q001: 100, q002: 150 });
      expect(notion.rows(a.profile.settingsDbId).filter((r) => r.properties.Name.title[0].plain_text === 'Liked quotes')).toHaveLength(1);
    });

    it('a large like list (over 2000 characters) is stored in chunks and read back whole', async () => {
      const a = await makeDevice(notion, 'A');
      const b = await makeDevice(notion, 'B');
      for (let i = 1; i <= 190; i++) a.store.setQuoteLike(`q${String(i).padStart(3, '0')}`, true, 1000 + i);
      await a.sync.syncNow();
      const row = notion.rows(a.profile.settingsDbId).find((r) => r.properties.Name.title[0].plain_text === 'Liked quotes')!;
      expect(row.properties.Data.rich_text.length).toBeGreaterThan(1);
      expect(row.properties.Data.rich_text.every((t: any) => t.plain_text.length <= 2000)).toBe(true);
      await b.sync.syncNow();
      expect(Object.keys(b.store.snapshot.quoteLikes)).toHaveLength(190);
    });

    it('the likes row is never mistaken for the settings row, and vice versa', async () => {
      const a = await makeDevice(notion, 'A');
      a.store.setQuoteLike('q001', true, 100); // likes row is created BEFORE any settings change
      await a.sync.syncNow();
      a.store.setShared({ ...DEFAULT_SHARED, focusMinutes: 50 }, 900_000, true);
      const b = await makeDevice(notion, 'B');
      await a.sync.syncNow();
      await b.sync.syncNow();
      expect(b.store.snapshot.shared.value.focusMinutes).toBe(50);
      expect(b.store.snapshot.quoteLikes).toEqual({ q001: 100 });
    });

    it('does not touch Notion for likes when nothing changed', async () => {
      const a = await makeDevice(notion, 'A');
      a.store.setQuoteLike('q001', true, 100);
      await a.sync.syncNow();
      notion.log.length = 0;
      await a.sync.syncNow();
      expect(notion.log.filter((l) => l.method !== 'POST' || !l.path.endsWith('/query'))).toHaveLength(0);
    });
  });

  describe('goals', () => {
    const goalRec = (id: string) => record({ id, updatedAt: 100, cycleGoal: 'Grammar', blockGoal: 'Tenses' });

    it('goals reach another device', async () => {
      const a = await makeDevice(notion, 'A');
      const b = await makeDevice(notion, 'B');
      a.store.saveLocal(goalRec('g1'));
      await a.sync.syncNow();
      await b.sync.syncNow();
      expect(b.store.snapshot.records.g1).toMatchObject({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
    });

    it('a database created before goals existed is upgraded automatically', async () => {
      const a = await makeDevice(notion, 'A');
      const db = notion.dbs.get(a.profile.sessionsDbId)!;
      db.props.delete('Cycle goal');
      db.props.delete('Block goal');
      a.store.saveLocal(goalRec('g1'));
      const res = await a.sync.syncNow();
      expect(res.ok).toBe(true);
      expect(db.props.has('Cycle goal') && db.props.has('Block goal')).toBe(true);
      expect(a.store.snapshot.notionGoalColumns).toBe(true);
      const row = notion.rows(a.profile.sessionsDbId)[0]!;
      expect(row.properties['Block goal'].rich_text[0].plain_text).toBe('Tenses');
    });

    it('if the upgrade is refused, sessions still sync and goals travel in the JSON column', async () => {
      const a = await makeDevice(notion, 'A');
      const b = await makeDevice(notion, 'B');
      const db = notion.dbs.get(a.profile.sessionsDbId)!;
      db.props.delete('Cycle goal');
      db.props.delete('Block goal');
      notion.failDatabasePatch = 403;
      a.store.saveLocal(goalRec('g1'));
      const res = await a.sync.syncNow();
      expect(res.ok).toBe(true);
      expect(a.store.snapshot.notionGoalColumns).toBe(false);
      notion.failDatabasePatch = 403;
      await b.sync.syncNow();
      expect(b.store.snapshot.records.g1).toMatchObject({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
    });

    it('the upgrade runs once per link, not on every sync', async () => {
      const a = await makeDevice(notion, 'A');
      await a.sync.syncNow();
      notion.log.length = 0;
      await a.sync.syncNow();
      expect(notion.log.filter((l) => l.method === 'PATCH' && l.path.startsWith('/databases'))).toHaveLength(0);
    });

    it('a goal edited in Notion comes back to the app', async () => {
      const a = await makeDevice(notion, 'A');
      a.store.saveLocal(goalRec('g1'));
      await a.sync.syncNow();
      const row = notion.rows(a.profile.sessionsDbId)[0]!;
      row.properties['Block goal'] = { rich_text: [{ type: 'text', text: { content: 'Graphs' }, plain_text: 'Graphs' }] };
      row.last_edited_time = new Date(notion.clockMs + 120_000).toISOString();
      await a.sync.syncNow();
      expect(a.store.snapshot.records.g1?.blockGoal).toBe('Graphs');
    });
  });

  describe('shared settings', () => {
    it('publishes settings on first connection', async () => {
      const a = await makeDevice(notion, 'A');
      a.store.setShared({ ...DEFAULT_SHARED, focusMinutes: 50 }, 5000, true);
      await a.sync.syncNow();
      expect(notion.rows(a.profile.settingsDbId)).toHaveLength(1);
      expect(a.store.snapshot.shared.dirty).toBe(false);
    });

    it('a new device adopts the settings of the first device', async () => {
      const a = await makeDevice(notion, 'A');
      const b = await makeDevice(notion, 'B');
      a.store.setShared({ ...DEFAULT_SHARED, focusMinutes: 50, longBreakMinutes: 20 }, 5000, true);
      await a.sync.syncNow();
      await b.sync.syncNow();
      expect(b.store.snapshot.shared.value).toMatchObject({ focusMinutes: 50, longBreakMinutes: 20 });
      expect(b.store.snapshot.shared.dirty).toBe(false);
    });

    it('a default new device does not overwrite existing remote settings', async () => {
      const a = await makeDevice(notion, 'A');
      const b = await makeDevice(notion, 'B');
      a.store.setShared({ ...DEFAULT_SHARED, focusMinutes: 45 }, 5000, true);
      await a.sync.syncNow();
      await b.sync.syncNow();
      await a.sync.syncNow();
      expect(a.store.snapshot.shared.value.focusMinutes).toBe(45);
      expect(notion.rows(a.profile.settingsDbId)).toHaveLength(1);
    });

    it('later edits propagate and the newest wins', async () => {
      const a = await makeDevice(notion, 'A');
      const b = await makeDevice(notion, 'B');
      await a.sync.syncNow();
      await b.sync.syncNow();
      b.store.setShared({ ...DEFAULT_SHARED, shortBreakMinutes: 9 }, 900_000, true);
      await b.sync.syncNow();
      await a.sync.syncNow();
      expect(a.store.snapshot.shared.value.shortBreakMinutes).toBe(9);
    });

    it('the app language travels with the shared settings', async () => {
      const a = await makeDevice(notion, 'A');
      const b = await makeDevice(notion, 'B');
      a.store.setShared({ ...DEFAULT_SHARED, language: 'uz' }, 5000, true);
      await a.sync.syncNow();
      await b.sync.syncNow();
      expect(b.store.snapshot.shared.value.language).toBe('uz');
      // and a later change on the other device comes back
      b.store.setShared({ ...DEFAULT_SHARED, language: 'ru' }, 900_000, true);
      await b.sync.syncNow();
      await a.sync.syncNow();
      expect(a.store.snapshot.shared.value.language).toBe('ru');
    });

    it('settings saved by an older app (no language) load as "system"', async () => {
      const a = await makeDevice(notion, 'A');
      a.store.setShared({ ...DEFAULT_SHARED, focusMinutes: 30 }, 5000, true);
      await a.sync.syncNow();
      const b = await makeDevice(notion, 'B');
      await b.sync.syncNow();
      expect(b.store.snapshot.shared.value.language).toBe('system');
    });

    it('never uploads device-only settings', async () => {
      const a = await makeDevice(notion, 'A');
      await a.sync.syncNow();
      const row = notion.rows(a.profile.settingsDbId)[0]!;
      const json = JSON.stringify(row.properties);
      expect(json).not.toContain('blockedApps');
      expect(json).not.toContain('dndShortcut');
    });
  });
});
