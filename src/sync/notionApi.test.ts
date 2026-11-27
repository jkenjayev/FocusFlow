import { describe, expect, it } from 'vitest';
import { FakeNotion } from './fakeNotion';
import { NotionApi, NotionError } from './notionApi';
import { NetworkError } from './http';

function setup() {
  const http = new FakeNotion();
  const sleeps: number[] = [];
  let t = 0;
  const client = { token: 'test-token' };
  const api = new NotionApi({
    http,
    getToken: async () => client.token,
    sleep: async (ms) => {
      sleeps.push(ms);
      t += ms;
    },
    now: () => t,
    minIntervalMs: 340,
  });
  http.share('p1');
  return { http, api, sleeps, client };
}

describe('NotionApi', () => {
  it('sends the bearer token and pinned API version', async () => {
    const { http, api } = setup();
    let seen: Record<string, string> = {};
    const orig = http.request.bind(http);
    http.request = async (r) => {
      seen = r.headers;
      return orig(r);
    };
    await api.getPage('p1');
    expect(seen.Authorization).toBe('Bearer test-token');
    expect(seen['Notion-Version']).toBe('2022-06-28');
  });

  it('fails clearly when no token is configured', async () => {
    const http = new FakeNotion();
    const api = new NotionApi({ http, getToken: async () => null, sleep: async () => {} });
    await expect(api.getPage('p1')).rejects.toMatchObject({ status: 401 });
    expect(http.log).toHaveLength(0);
  });

  it('maps 401 to an auth error and 404 to "not shared"', async () => {
    const { http, api } = setup();
    await expect(api.getPage('missing')).rejects.toSatisfy((e) => (e as NotionError).isNotShared);
    http.token = 'rotated-on-server';
    await expect(api.getPage('p1')).rejects.toSatisfy((e) => (e as NotionError).isAuth);
  });

  it('retries 429 honouring Retry-After', async () => {
    const { http, api, sleeps } = setup();
    http.failures = [{ status: 429, headers: { 'retry-after': '2' } }];
    await expect(api.getPage('p1')).resolves.toBeDefined();
    expect(sleeps).toContain(2000);
    expect(http.log).toHaveLength(2);
  });

  it('retries 5xx with backoff then gives up with the Notion message', async () => {
    const { http, api } = setup();
    http.failures = Array.from({ length: 10 }, () => ({ status: 503, code: 'service_unavailable' }));
    await expect(api.getPage('p1')).rejects.toMatchObject({ status: 503, code: 'service_unavailable' });
    expect(http.log).toHaveLength(5); // 1 try + 4 retries
  });

  it('does not retry client errors', async () => {
    const { http, api } = setup();
    http.failures = [{ status: 400, code: 'validation_error' }];
    await expect(api.getPage('p1')).rejects.toMatchObject({ status: 400 });
    expect(http.log).toHaveLength(1);
  });

  it('retries once on a network blip, then surfaces NetworkError', async () => {
    const { http, api } = setup();
    http.offline = true;
    await expect(api.getPage('p1')).rejects.toBeInstanceOf(NetworkError);
  });

  it('spaces requests to respect the rate limit', async () => {
    const { api, sleeps } = setup();
    await api.getPage('p1');
    await api.getPage('p1');
    await api.getPage('p1');
    expect(sleeps.filter((s) => s > 0).length).toBeGreaterThanOrEqual(2);
  });

  it('never puts the token into error messages', async () => {
    const { http, api } = setup();
    http.token = 'other-on-server';
    const err = await api.getPage('p1').catch((e: Error) => e);
    expect(String((err as Error).message)).not.toContain('test-token');
  });
});
