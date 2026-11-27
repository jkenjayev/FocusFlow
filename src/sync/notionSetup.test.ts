import { describe, expect, it } from 'vitest';
import { FakeNotion } from './fakeNotion';
import { NotionApi } from './notionApi';
import { ensureDatabases } from './notionSetup';
import { SESSIONS_DB_TITLE, SETTINGS_DB_TITLE } from './notionSchema';

function api(http: FakeNotion) {
  return new NotionApi({ http, getToken: async () => 'test-token', sleep: async () => {}, minIntervalMs: 0 });
}

describe('ensureDatabases', () => {
  it('creates the two databases with the expected titles', async () => {
    const http = new FakeNotion();
    http.share('p');
    const ids = await ensureDatabases(api(http), 'p');
    expect(http.dbs.get(ids.sessionsDbId)?.title).toBe(SESSIONS_DB_TITLE);
    expect(http.dbs.get(ids.settingsDbId)?.title).toBe(SETTINGS_DB_TITLE);
  });

  it('is idempotent', async () => {
    const http = new FakeNotion();
    http.share('p');
    const first = await ensureDatabases(api(http), 'p');
    const second = await ensureDatabases(api(http), 'p');
    expect(second).toEqual(first);
    expect(http.dbs.size).toBe(2);
  });

  it('heals a partially created setup', async () => {
    const http = new FakeNotion();
    http.share('p');
    const first = await ensureDatabases(api(http), 'p');
    http.dbs.delete(first.settingsDbId);
    const healed = await ensureDatabases(api(http), 'p');
    expect(healed.sessionsDbId).toBe(first.sessionsDbId);
    expect(http.dbs.size).toBe(2);
  });

  it('fails with a "not shared" error when the integration cannot see the page', async () => {
    const http = new FakeNotion();
    await expect(ensureDatabases(api(http), 'unshared')).rejects.toMatchObject({ status: 404 });
    expect(http.dbs.size).toBe(0);
  });
});
