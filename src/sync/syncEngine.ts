import type { Profile } from '../core/types';
import type { LocalStore } from '../storage/localStore';
import { t } from '../i18n';
import '../i18n/messages';
import { NetworkError } from './http';
import { NotionError, type NotionApi, type NotionPage } from './notionApi';
import {
  P,
  pageToRecord,
  LIKES_ROW_TITLE,
  SETTINGS_ROW_PREFIX,
  goalColumnsPatch,
  likesToProperties,
  pageToLikes,
  pageToSettings,
  recordToProperties,
  settingsToProperties,
} from './notionSchema';
import { TodoSync } from './todoSync';

export type SyncFailureKind = 'not_configured' | 'offline' | 'auth' | 'not_shared' | 'other';

export interface SyncResult {
  ok: boolean;
  pulled: number;
  pushed: number;
  failure?: { kind: SyncFailureKind; message: string };
}

export interface SyncDeps {
  api: NotionApi;
  store: LocalStore;
  getProfile: () => Profile | null;
  now?: () => number;
}

/** Notion rounds last_edited_time to the minute, so we re-read a small overlap. Merges are idempotent. */
const CURSOR_OVERLAP_MS = 5 * 60_000;

export class SyncEngine {
  private inflight: Promise<SyncResult> | null = null;
  private readonly now: () => number;
  private readonly todos: TodoSync;

  constructor(private readonly deps: SyncDeps) {
    this.todos = new TodoSync(deps.api, deps.store);
    this.now = deps.now ?? (() => Date.now());
  }

  get isSyncing(): boolean {
    return this.inflight !== null;
  }

  /** Pull, merge, push. Concurrent calls share one run. Never throws. */
  syncNow(): Promise<SyncResult> {
    if (this.inflight) return this.inflight;
    const run = this.run().finally(() => {
      this.inflight = null;
    });
    this.inflight = run;
    return run;
  }

  private async run(): Promise<SyncResult> {
    const profile = this.deps.getProfile();
    if (!profile || !profile.sessionsDbId || !profile.settingsDbId) {
      return { ok: false, pulled: 0, pushed: 0, failure: { kind: 'not_configured', message: t('runtime.sync.notConnected') } };
    }
    let pulled = 0;
    let pushed = 0;
    try {
      await this.ensureGoalColumns(profile);
      pulled += await this.pullSessions(profile);
      pulled += await this.pullSettings(profile);
      pulled += await this.pullLikes(profile);
      pulled += await this.todos.pull(profile);
      pushed += await this.pushSessions(profile);
      pushed += await this.pushSettings(profile);
      pushed += await this.pushLikes(profile);
      pushed += await this.todos.push(profile);
      this.deps.store.setLastSync(this.now());
      return { ok: true, pulled, pushed };
    } catch (e) {
      return { ok: false, pulled, pushed, failure: classify(e) };
    }
  }

  /**
   * Databases created by an older version lack the goal columns. Adding columns is non-destructive.
   * If it fails (e.g. restricted integration) syncing still works: goals stay in the JSON column.
   */
  private async ensureGoalColumns(profile: Profile): Promise<void> {
    const { api, store } = this.deps;
    if (store.snapshot.notionGoalColumns) return;
    try {
      await api.updateDatabase(profile.sessionsDbId, goalColumnsPatch());
      store.setNotionGoalColumns(true);
    } catch (e) {
      if (e instanceof NetworkError || (e instanceof NotionError && (e.isAuth || e.isNotShared))) throw e;
      /* keep going without the columns */
    }
  }

  // ---- sessions ----------------------------------------------------------

  private async pullSessions(profile: Profile): Promise<number> {
    const { api, store } = this.deps;
    const cursor = store.snapshot.pullCursor;
    const after = cursor ? new Date(Date.parse(cursor) - CURSOR_OVERLAP_MS).toISOString() : null;

    let newest = cursor;
    let startCursor: string | undefined;
    let merged = 0;
    do {
      const res = await api.queryDatabase(profile.sessionsDbId, {
        page_size: 100,
        ...(startCursor ? { start_cursor: startCursor } : {}),
        ...(after ? { filter: { timestamp: 'last_edited_time', last_edited_time: { after } } } : {}),
      });
      const records = [];
      const pageIds: Record<string, string> = {};
      for (const page of res.results) {
        const rec = pageToRecord(page);
        if (rec) {
          records.push(rec);
          pageIds[rec.id] = page.id;
        }
        if (!newest || page.last_edited_time > newest) newest = page.last_edited_time;
      }
      store.rememberPageIds(pageIds);
      merged += store.mergeRemote(records);
      startCursor = res.has_more && res.next_cursor ? res.next_cursor : undefined;
    } while (startCursor);

    store.setCursor(newest);
    return merged;
  }

  private async pushSessions(profile: Profile): Promise<number> {
    const { api, store } = this.deps;
    let pushed = 0;
    for (const record of store.dirtyRecords()) {
      let pageId: string | undefined = store.snapshot.notionPageIds[record.id];
      if (!pageId) pageId = await this.findPageBySessionId(profile.sessionsDbId, record.id);

      const properties = recordToProperties(record, { goalColumns: store.snapshot.notionGoalColumns });
      let savedId: string;
      if (pageId) {
        try {
          savedId = (await api.updatePage(pageId, { properties })).id;
        } catch (e) {
          if (!(e instanceof NotionError && e.isNotShared)) throw e;
          // Row was deleted in Notion: write it again.
          savedId = (await api.createPage({ parent: { database_id: profile.sessionsDbId }, properties })).id;
        }
      } else {
        savedId = (await api.createPage({ parent: { database_id: profile.sessionsDbId }, properties })).id;
      }
      store.markPushed(record.id, record.updatedAt, savedId);
      pushed += 1;
    }
    return pushed;
  }

  /** Idempotency: a crash after "create" but before saving the mapping must not duplicate rows. */
  private async findPageBySessionId(dbId: string, sessionId: string): Promise<string | undefined> {
    const res = await this.deps.api.queryDatabase(dbId, {
      page_size: 1,
      filter: { property: P.sessionId, rich_text: { equals: sessionId } },
    });
    return res.results[0]?.id;
  }

  // ---- shared settings ---------------------------------------------------

  private async firstSettingsPage(dbId: string): Promise<NotionPage | undefined> {
    const res = await this.deps.api.queryDatabase(dbId, {
      page_size: 1,
      filter: { property: P.name, title: { starts_with: SETTINGS_ROW_PREFIX } },
      sorts: [{ timestamp: 'created_time', direction: 'ascending' }],
    });
    return res.results[0];
  }

  // ---- liked quotes ------------------------------------------------------

  private async likesPage(dbId: string): Promise<NotionPage | undefined> {
    const res = await this.deps.api.queryDatabase(dbId, {
      page_size: 1,
      filter: { property: P.name, title: { equals: LIKES_ROW_TITLE } },
      sorts: [{ timestamp: 'created_time', direction: 'ascending' }],
    });
    return res.results[0];
  }

  private async pullLikes(profile: Profile): Promise<number> {
    const { store } = this.deps;
    const page = await this.likesPage(profile.settingsDbId);
    if (!page) return 0;
    store.rememberLikesPage(page.id);
    const remote = pageToLikes(page);
    return remote && store.mergeRemoteLikes(remote) ? 1 : 0;
  }

  private async pushLikes(profile: Profile): Promise<number> {
    const { api, store } = this.deps;
    if (!store.snapshot.quoteLikesDirty) return 0;
    const properties = likesToProperties(store.snapshot.quoteLikes);
    const known = store.snapshot.notionLikesPageId;
    const id = known
      ? (await api.updatePage(known, { properties: { [P.data]: properties[P.data] } })).id
      : (await api.createPage({ parent: { database_id: profile.settingsDbId }, properties })).id;
    store.markLikesPushed(id);
    return 1;
  }

  private async pullSettings(profile: Profile): Promise<number> {
    const { store } = this.deps;
    const page = await this.firstSettingsPage(profile.settingsDbId);
    if (!page) return 0;
    if (store.snapshot.shared.notionPageId !== page.id) {
      store.markSharedPushed(store.snapshot.shared.updatedAt, page.id);
    }
    const remote = pageToSettings(page);
    if (remote && remote.updatedAt > store.snapshot.shared.updatedAt) {
      store.adoptRemoteShared(remote.shared, remote.updatedAt);
      return 1;
    }
    return 0;
  }

  private async pushSettings(profile: Profile): Promise<number> {
    const { api, store } = this.deps;
    const state = store.snapshot.shared;
    const hasRemoteRow = state.notionPageId !== null;
    if (hasRemoteRow && !state.dirty) return 0;

    // First connection with no remote row: publish our settings with a real timestamp.
    let updatedAt = state.updatedAt;
    if (updatedAt === 0) {
      updatedAt = this.now();
      store.setShared(state.value, updatedAt, true);
    }
    const properties = settingsToProperties(profile.title, state.value, updatedAt);
    const id = hasRemoteRow
      ? (await api.updatePage(state.notionPageId as string, { properties: { [P.data]: properties[P.data] } })).id
      : (await api.createPage({ parent: { database_id: profile.settingsDbId }, properties })).id;
    store.markSharedPushed(updatedAt, id);
    return 1;
  }
}

export function classify(e: unknown): { kind: SyncFailureKind; message: string } {
  if (e instanceof NetworkError) {
    return { kind: 'offline', message: t('runtime.sync.offline') };
  }
  if (e instanceof NotionError) {
    if (e.isAuth) return { kind: 'auth', message: t('runtime.sync.auth') };
    if (e.isNotShared) {
      return {
        kind: 'not_shared',
        message: t('runtime.sync.notShared'),
      };
    }
    // Our own generic text (NotionApi) is translated; a message written by Notion itself stays as it came.
    const generic = /^Notion request failed \((\d+)\)\.$/.exec(e.message);
    return { kind: 'other', message: generic ? t('runtime.sync.requestFailed', { status: generic[1] as string }) : e.message };
  }
  return { kind: 'other', message: e instanceof Error ? e.message : t('runtime.sync.unknown') };
}
