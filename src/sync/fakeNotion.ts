import { NetworkError, type HttpClient, type HttpRequest, type HttpResponse } from './http';

interface FakePage {
  id: string;
  dbId: string | null;
  properties: Record<string, any>;
  created_time: string;
  last_edited_time: string;
  archived: boolean;
}

interface FakeDb {
  id: string;
  parent: string;
  title: string;
  props: Set<string>;
}

/** Test double that behaves like the parts of the Notion REST API FocusFlow uses. */
export class FakeNotion implements HttpClient {
  readonly pages = new Map<string, FakePage>();
  readonly dbs = new Map<string, FakeDb>();
  readonly sharedPages = new Set<string>();
  readonly log: Array<{ method: string; path: string; body: any }> = [];
  token = 'test-token';
  offline = false;
  /** Real Notion rejects unknown property names: so does the fake (set false to relax). */
  strictSchema = true;
  /** Make the next database PATCH fail with this status (to test the fallback). */
  failDatabasePatch: number | null = null;
  /** Scripted failures consumed one per request, e.g. [{status:429, headers:{'retry-after':'1'}}]. */
  failures: Array<{ status: number; headers?: Record<string, string>; code?: string }> = [];
  clockMs = Date.UTC(2026, 0, 5, 9, 0, 0);
  private seq = 0;

  share(pageId: string): void {
    this.sharedPages.add(pageId);
  }

  /** Each write happens at a new minute (Notion rounds edit times to the minute). */
  private stamp(): string {
    this.clockMs += 60_000;
    return new Date(this.clockMs).toISOString();
  }

  private id(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${String(this.seq).padStart(4, '0')}`;
  }

  rows(dbId: string): FakePage[] {
    return [...this.pages.values()].filter((p) => p.dbId === dbId && !p.archived);
  }

  async request(req: HttpRequest): Promise<HttpResponse> {
    if (this.offline) throw new NetworkError('offline');
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/v1/, '');
    const body = req.body ? JSON.parse(req.body) : undefined;
    this.log.push({ method: req.method, path, body });

    if (req.headers.Authorization !== `Bearer ${this.token}`) return this.err(401, 'unauthorized', 'API token is invalid.');
    const scripted = this.failures.shift();
    if (scripted) return this.err(scripted.status, scripted.code ?? 'rate_limited', 'scripted', scripted.headers);

    let m: RegExpMatchArray | null;
    if (req.method === 'GET' && (m = path.match(/^\/pages\/([^/]+)$/))) return this.getPage(m[1]!);
    if (req.method === 'GET' && (m = path.match(/^\/blocks\/([^/]+)\/children$/))) return this.children(m[1]!);
    if (req.method === 'POST' && path === '/databases') return this.createDb(body);
    if (req.method === 'PATCH' && (m = path.match(/^\/databases\/([^/]+)$/))) return this.patchDb(m[1]!, body);
    if (req.method === 'POST' && (m = path.match(/^\/databases\/([^/]+)\/query$/))) return this.query(m[1]!, body);
    if (req.method === 'POST' && path === '/pages') return this.createPage(body);
    if (req.method === 'PATCH' && (m = path.match(/^\/pages\/([^/]+)$/))) return this.patchPage(m[1]!, body);
    return this.err(400, 'invalid_request_url', `unhandled ${req.method} ${path}`);
  }

  private ok(json: unknown): HttpResponse {
    return { status: 200, headers: {}, text: JSON.stringify(json) };
  }

  private err(status: number, code: string, message: string, headers: Record<string, string> = {}): HttpResponse {
    return { status, headers, text: JSON.stringify({ object: 'error', status, code, message }) };
  }

  private view(p: FakePage) {
    return { object: 'page', id: p.id, archived: p.archived, created_time: p.created_time, last_edited_time: p.last_edited_time, properties: p.properties };
  }

  private getPage(id: string): HttpResponse {
    if (this.sharedPages.has(id)) return this.ok({ object: 'page', id, archived: false, created_time: '', last_edited_time: '', properties: {} });
    const p = this.pages.get(id);
    if (!p || p.archived) return this.err(404, 'object_not_found', 'Could not find page.');
    return this.ok(this.view(p));
  }

  private children(parent: string): HttpResponse {
    if (!this.sharedPages.has(parent)) return this.err(404, 'object_not_found', 'Could not find block.');
    const results = [...this.dbs.values()]
      .filter((d) => d.parent === parent)
      .map((d) => ({ object: 'block', id: d.id, type: 'child_database', child_database: { title: d.title } }));
    return this.ok({ results, has_more: false, next_cursor: null });
  }

  private createDb(body: any): HttpResponse {
    const parent = body.parent?.page_id as string;
    if (!this.sharedPages.has(parent)) return this.err(404, 'object_not_found', 'Parent not shared.');
    const id = this.id('db');
    this.dbs.set(id, { id, parent, title: body.title[0].text.content, props: new Set(Object.keys(body.properties ?? {})) });
    return this.ok({ object: 'database', id });
  }

  private patchDb(id: string, body: any): HttpResponse {
    const db = this.dbs.get(id);
    if (!db) return this.err(404, 'object_not_found', 'Database not found.');
    if (this.failDatabasePatch !== null) {
      const status = this.failDatabasePatch;
      this.failDatabasePatch = null;
      return this.err(status, status === 403 ? 'restricted_resource' : 'validation_error', 'cannot update database');
    }
    for (const k of Object.keys(body.properties ?? {})) db.props.add(k);
    return this.ok({ object: 'database', id });
  }

  private unknownProps(dbId: string, props: Record<string, unknown>): string[] {
    const db = this.dbs.get(dbId);
    return !this.strictSchema || !db ? [] : Object.keys(props).filter((k) => !db.props.has(k));
  }

  private normalise(props: Record<string, any>): Record<string, any> {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(props)) {
      const copy: any = { ...v };
      for (const key of ['title', 'rich_text']) {
        if (Array.isArray(v[key])) {
          copy[key] = v[key].map((t: any) => ({ ...t, plain_text: t.text?.content ?? '' }));
        }
      }
      out[k] = copy;
    }
    return out;
  }

  private createPage(body: any): HttpResponse {
    const dbId = body.parent?.database_id as string;
    if (!this.dbs.has(dbId)) return this.err(404, 'object_not_found', 'Database not found.');
    const unknown = this.unknownProps(dbId, body.properties ?? {});
    if (unknown.length) return this.err(400, 'validation_error', `${unknown[0]} is not a property that exists.`);
    const t = this.stamp();
    const id = this.id('page');
    this.pages.set(id, { id, dbId, properties: this.normalise(body.properties), created_time: t, last_edited_time: t, archived: false });
    return this.ok(this.view(this.pages.get(id)!));
  }

  private patchPage(id: string, body: any): HttpResponse {
    const p = this.pages.get(id);
    if (!p || p.archived) return this.err(404, 'object_not_found', 'Could not find page.');
    const unknown = p.dbId ? this.unknownProps(p.dbId, body.properties ?? {}) : [];
    if (unknown.length) return this.err(400, 'validation_error', `${unknown[0]} is not a property that exists.`);
    p.properties = { ...p.properties, ...this.normalise(body.properties) };
    p.last_edited_time = this.stamp();
    return this.ok(this.view(p));
  }

  private query(dbId: string, body: any): HttpResponse {
    if (!this.dbs.has(dbId)) return this.err(404, 'object_not_found', 'Database not found.');
    let rows = this.rows(dbId);
    const f = body?.filter;
    if (f?.timestamp === 'last_edited_time') {
      rows = rows.filter((r) => r.last_edited_time > f.last_edited_time.after);
    } else if (f?.property && f.title) {
      const title = (r: FakePage) => (r.properties[f.property]?.title ?? []).map((t: any) => t.plain_text).join('');
      if (f.title.equals !== undefined) rows = rows.filter((r) => title(r) === f.title.equals);
      if (f.title.starts_with !== undefined) rows = rows.filter((r) => title(r).startsWith(f.title.starts_with));
    } else if (f?.property && f.rich_text?.equals !== undefined) {
      rows = rows.filter((r) => (r.properties[f.property]?.rich_text ?? []).map((t: any) => t.plain_text).join('') === f.rich_text.equals);
    }
    rows.sort((a, b) => a.created_time.localeCompare(b.created_time));
    const size = body?.page_size ?? 100;
    const start = body?.start_cursor ? Number(body.start_cursor) : 0;
    const slice = rows.slice(start, start + size);
    const more = start + size < rows.length;
    return this.ok({ results: slice.map((r) => this.view(r)), has_more: more, next_cursor: more ? String(start + size) : null });
  }

  /** Simulates the user deleting a row in the Notion UI. */
  archiveRow(pageId: string): void {
    const p = this.pages.get(pageId);
    if (p) {
      p.archived = true;
      p.last_edited_time = this.stamp();
    }
  }

  /** Simulates the user ticking a checkbox in the Notion UI. */
  setCheckbox(pageId: string, prop: string, value: boolean): void {
    const p = this.pages.get(pageId)!;
    p.properties[prop] = { checkbox: value };
    p.last_edited_time = this.stamp();
  }
}
