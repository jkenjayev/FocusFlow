import { NetworkError, type HttpClient } from './http';

export const NOTION_API = 'https://api.notion.com/v1';
export const NOTION_VERSION = '2022-06-28';

export class NotionError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null = null,
  ) {
    super(message);
    this.name = 'NotionError';
  }

  get isAuth(): boolean {
    return this.status === 401;
  }
  get isNotShared(): boolean {
    return this.status === 404 || this.code === 'object_not_found';
  }
}

export interface NotionApiOptions {
  http: HttpClient;
  /** Read lazily for every call so the secret is never kept on this object. */
  getToken: () => Promise<string | null>;
  sleep?: (ms: number) => Promise<void>;
  /** Notion allows ~3 requests/second on average. */
  minIntervalMs?: number;
  maxRetries?: number;
  now?: () => number;
}

export interface NotionRichText {
  plain_text?: string;
}

export interface NotionPage {
  id: string;
  archived?: boolean;
  last_edited_time: string;
  created_time?: string;
  properties: Record<string, unknown>;
}

export interface NotionBlock {
  id: string;
  type: string;
  child_database?: { title: string };
}

export interface NotionList<T> {
  results: T[];
  has_more: boolean;
  next_cursor: string | null;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Thin, typed wrapper for the handful of Notion endpoints FocusFlow needs. */
export class NotionApi {
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly minInterval: number;
  private readonly maxRetries: number;
  private readonly now: () => number;
  private lastRequestAt = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly opts: NotionApiOptions) {
    this.sleep = opts.sleep ?? defaultSleep;
    this.minInterval = opts.minIntervalMs ?? 340;
    this.maxRetries = opts.maxRetries ?? 4;
    this.now = opts.now ?? (() => Date.now());
  }

  getPage(pageId: string): Promise<NotionPage> {
    return this.call('GET', `/pages/${pageId}`);
  }

  listChildren(blockId: string, cursor?: string): Promise<NotionList<NotionBlock>> {
    const q = new URLSearchParams({ page_size: '100' });
    if (cursor) q.set('start_cursor', cursor);
    return this.call('GET', `/blocks/${blockId}/children?${q.toString()}`);
  }

  createDatabase(body: unknown): Promise<{ id: string }> {
    return this.call('POST', '/databases', body);
  }

  /** Adds or changes columns. Never removes data. */
  updateDatabase(databaseId: string, body: unknown): Promise<{ id: string }> {
    return this.call('PATCH', `/databases/${databaseId}`, body);
  }

  queryDatabase(databaseId: string, body: unknown): Promise<NotionList<NotionPage>> {
    return this.call('POST', `/databases/${databaseId}/query`, body);
  }

  createPage(body: unknown): Promise<NotionPage> {
    return this.call('POST', '/pages', body);
  }

  updatePage(pageId: string, body: unknown): Promise<NotionPage> {
    return this.call('PATCH', `/pages/${pageId}`, body);
  }

  /** Serialises requests and spaces them out, so bursts never trip the rate limit. */
  private call<T>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
    const run = async (): Promise<T> => {
      const wait = this.lastRequestAt + this.minInterval - this.now();
      if (wait > 0) await this.sleep(wait);
      try {
        return await this.send<T>(method, path, body);
      } finally {
        this.lastRequestAt = this.now();
      }
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async send<T>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
    const token = await this.opts.getToken();
    if (!token) throw new NotionError('No Notion token is set on this device.', 401, 'unauthorized');

    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await this.opts.http.request({
          method,
          url: `${NOTION_API}${path}`,
          headers: {
            Authorization: `Bearer ${token}`,
            'Notion-Version': NOTION_VERSION,
            'Content-Type': 'application/json',
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch (e) {
        if (e instanceof NetworkError && attempt < 1) {
          await this.sleep(500); // one quick retry for flaky Wi-Fi
          continue;
        }
        throw e;
      }

      if (res.status >= 200 && res.status < 300) return JSON.parse(res.text) as T;

      const retryable = res.status === 429 || res.status >= 500;
      if (retryable && attempt < this.maxRetries) {
        const retryAfter = Number(res.headers['retry-after']);
        const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt;
        await this.sleep(Math.min(delay, 30_000));
        continue;
      }
      throw toNotionError(res.status, res.text);
    }
  }
}

function toNotionError(status: number, text: string): NotionError {
  let code: string | null = null;
  let message = `Notion request failed (${status}).`;
  try {
    const parsed = JSON.parse(text) as { code?: string; message?: string };
    code = parsed.code ?? null;
    if (parsed.message) message = parsed.message;
  } catch {
    /* non-JSON error body: keep the generic message */
  }
  return new NotionError(message, status, code);
}
