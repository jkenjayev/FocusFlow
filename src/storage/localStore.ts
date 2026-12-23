import { mergeLikes, sameLikes, sanitizeLikes, setLike, pushRecent, type QuoteLikes } from '../core/quotes';
import { DEFAULT_SHARED, sanitizeShared } from '../core/settings';
import { mergeTodos, sameTodos, sanitizeTodos, type Todos } from '../core/todos';
import type { SessionRecord, SharedSettings } from '../core/types';
import { readJson, type KeyValueStore } from './kv';

export interface SharedSettingsState {
  value: SharedSettings;
  updatedAt: number;
  /** Changed locally and not yet pushed to Notion. */
  dirty: boolean;
  notionPageId: string | null;
}

export interface LocalData {
  version: 1;
  records: Record<string, SessionRecord>;
  /** Record ids whose latest version has not reached Notion yet (the outbox). */
  dirty: string[];
  notionPageIds: Record<string, string>;
  /** ISO time of the newest Notion edit we have merged. */
  pullCursor: string | null;
  shared: SharedSettingsState;
  lastSyncAt: number | null;
  /** The Notion sessions database has the goal columns. */
  notionGoalColumns: boolean;
  /** Liked quotes: id -> timestamp (positive liked, negative un-liked). Synced. */
  quoteLikes: QuoteLikes;
  /** Likes changed locally and not yet pushed to Notion. */
  quoteLikesDirty: boolean;
  notionLikesPageId: string | null;
  /** The to-do checklist, by item id (with tombstones). Synced. */
  todos: Todos;
  /** Checklist changed locally and not yet pushed to Notion. */
  todosDirty: boolean;
  notionTodosPageId: string | null;
  /** Quotes shown recently on this device (never synced), so the next one is fresh. */
  recentQuotes: string[];
  /** Obsidian: only tracked while sync is enabled, so the list cannot grow unseen. */
  obsidianTracking: boolean;
  /** Record ids whose note in the vault is missing or out of date. */
  obsidianDirty: string[];
  obsidianLikesDirty: boolean;
  /** Vault file (relative path) -> modification time when we last read it. A late-arriving old file is still new to us. */
  obsidianSeen: Record<string, number>;
  lastObsidianSyncAt: number | null;
}

export interface LocalChange {
  /** There is something new to send to Notion or the vault. False for the sync's own bookkeeping. */
  needsSync: boolean;
}

const KEY = 'data.json';

export function emptyData(): LocalData {
  return {
    version: 1,
    records: {},
    dirty: [],
    notionPageIds: {},
    pullCursor: null,
    shared: { value: DEFAULT_SHARED, updatedAt: 0, dirty: false, notionPageId: null },
    lastSyncAt: null,
    notionGoalColumns: false,
    quoteLikes: {},
    quoteLikesDirty: false,
    notionLikesPageId: null,
    todos: {},
    todosDirty: false,
    notionTodosPageId: null,
    recentQuotes: [],
    obsidianTracking: false,
    obsidianDirty: [],
    obsidianLikesDirty: false,
    obsidianSeen: {},
    lastObsidianSyncAt: null,
  };
}

/**
 * Local-first source of truth: every session is saved here first, then queued
 * (`dirty`) for Notion. Writes are serialised so the file is never torn.
 */
export class LocalStore {
  private data: LocalData;
  private writing: Promise<void> = Promise.resolve();
  private readonly listeners = new Set<(change: LocalChange) => void>();

  private constructor(
    private readonly kv: KeyValueStore,
    data: LocalData,
  ) {
    this.data = data;
  }

  static async open(kv: KeyValueStore): Promise<LocalStore> {
    const stored = await readJson<Partial<LocalData>>(kv, KEY);
    const base = emptyData();
    const data: LocalData =
      stored && stored.version === 1
        ? {
            ...base,
            ...stored,
            records: stored.records ?? {},
            dirty: Array.isArray(stored.dirty) ? stored.dirty : [],
            notionPageIds: stored.notionPageIds ?? {},
            quoteLikes: sanitizeLikes(stored.quoteLikes),
            todos: sanitizeTodos(stored.todos),
            recentQuotes: Array.isArray(stored.recentQuotes) ? stored.recentQuotes.filter((x) => typeof x === 'string').slice(-60) : [],
            obsidianDirty: Array.isArray(stored.obsidianDirty) ? stored.obsidianDirty : [],
            obsidianSeen: stored.obsidianSeen && typeof stored.obsidianSeen === 'object' ? stored.obsidianSeen : {},
            shared: {
              ...base.shared,
              ...(stored.shared ?? {}),
              value: sanitizeShared(stored.shared?.value),
            },
          }
        : base;
    return new LocalStore(kv, data);
  }

  subscribe(l: (change: LocalChange) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  get snapshot(): Readonly<LocalData> {
    return this.data;
  }

  allRecords(): SessionRecord[] {
    return Object.values(this.data.records).sort((a, b) => a.startedAt - b.startedAt);
  }

  /** Adds or replaces a record created on this device and queues it for sync. */
  saveLocal(record: SessionRecord): void {
    this.data.records[record.id] = record;
    if (!this.data.dirty.includes(record.id)) this.data.dirty.push(record.id);
    this.markObsidianDirty(record.id);
    this.changed(true);
  }

  private markObsidianDirty(id: string): void {
    if (this.data.obsidianTracking && !this.data.obsidianDirty.includes(id)) this.data.obsidianDirty.push(id);
  }

  /** Soft delete (kept so the deletion can sync to other devices). */
  softDelete(id: string, now: number): void {
    const r = this.data.records[id];
    if (!r || r.deleted) return;
    this.saveLocal({ ...r, deleted: true, updatedAt: now });
  }

  /**
   * Merges records coming from a backend. Last write wins on `updatedAt`; ties keep local.
   * What one backend delivered is queued for the *other* one, never echoed back to its source.
   */
  mergeRemote(remote: readonly SessionRecord[], source: 'notion' | 'obsidian' = 'notion'): number {
    let changed = 0;
    for (const r of remote) {
      const local = this.data.records[r.id];
      if (!local || r.updatedAt > local.updatedAt) {
        this.data.records[r.id] = r;
        if (source === 'notion') {
          this.data.dirty = this.data.dirty.filter((id) => id !== r.id);
          this.markObsidianDirty(r.id);
        } else {
          this.data.obsidianDirty = this.data.obsidianDirty.filter((id) => id !== r.id);
          if (!this.data.dirty.includes(r.id)) this.data.dirty.push(r.id);
        }
        changed += 1;
      }
    }
    if (changed > 0) this.changed(source === 'obsidian' || this.data.obsidianTracking);
    return changed;
  }

  dirtyRecords(): SessionRecord[] {
    return this.data.dirty.flatMap((id) => {
      const r = this.data.records[id];
      return r ? [r] : [];
    });
  }

  /** Clears the outbox flag only if the record was not edited again while pushing. */
  markPushed(id: string, pushedUpdatedAt: number, notionPageId: string): void {
    this.data.notionPageIds[id] = notionPageId;
    const current = this.data.records[id];
    if (current && current.updatedAt === pushedUpdatedAt) {
      this.data.dirty = this.data.dirty.filter((d) => d !== id);
    }
    this.changed();
  }

  rememberPageIds(map: Record<string, string>): void {
    let changed = false;
    for (const [id, pageId] of Object.entries(map)) {
      if (this.data.notionPageIds[id] !== pageId) {
        this.data.notionPageIds[id] = pageId;
        changed = true;
      }
    }
    if (changed) this.changed();
  }

  // ---- quotes ------------------------------------------------------------

  setQuoteLike(id: string, liked: boolean, now: number): void {
    const next = setLike(this.data.quoteLikes, id, liked, now);
    if (sameLikes(next, this.data.quoteLikes)) return;
    this.data.quoteLikes = next;
    this.data.quoteLikesDirty = true;
    if (this.data.obsidianTracking) this.data.obsidianLikesDirty = true;
    this.changed(true);
  }

  /** Merges likes from Notion. Returns true if anything changed locally. */
  mergeRemoteLikes(remote: QuoteLikes): boolean {
    const merged = mergeLikes(this.data.quoteLikes, remote);
    const changed = !sameLikes(merged, this.data.quoteLikes);
    this.data.quoteLikes = merged;
    // If we hold something newer than the remote copy, it still has to go up.
    this.data.quoteLikesDirty = !sameLikes(merged, remote);
    const forVault = changed && this.data.obsidianTracking;
    if (forVault) this.data.obsidianLikesDirty = true;
    this.changed(forVault);
    return changed;
  }

  markLikesPushed(pageId: string): void {
    this.data.notionLikesPageId = pageId;
    this.data.quoteLikesDirty = false;
    this.changed();
  }

  rememberLikesPage(pageId: string): void {
    if (this.data.notionLikesPageId === pageId) return;
    this.data.notionLikesPageId = pageId;
    this.changed();
  }

  rememberQuote(id: string): void {
    this.data.recentQuotes = pushRecent(this.data.recentQuotes, id);
    this.changed();
  }

  // ---- to-do checklist ---------------------------------------------------

  /** A change made on this device: saved and queued for Notion. */
  setTodos(next: Todos): void {
    if (sameTodos(next, this.data.todos)) return;
    this.data.todos = next;
    this.data.todosDirty = true;
    this.changed(true);
  }

  /** Merges the checklist from Notion. Returns true if anything changed locally. */
  mergeRemoteTodos(remote: Todos): boolean {
    const merged = mergeTodos(this.data.todos, remote);
    const changed = !sameTodos(merged, this.data.todos);
    // If we hold something newer than the remote copy, it still has to go up.
    const dirty = !sameTodos(merged, remote);
    if (!changed && dirty === this.data.todosDirty) return false;
    this.data.todos = merged;
    this.data.todosDirty = dirty;
    this.changed();
    return changed;
  }

  /** Which Notion row holds the checklist; null = there is none, so ours has to be written again. */
  linkTodosPage(pageId: string | null): void {
    if (this.data.notionTodosPageId === pageId) return;
    this.data.notionTodosPageId = pageId;
    if (pageId === null) this.data.todosDirty = Object.keys(this.data.todos).length > 0;
    this.changed();
  }

  /** Clears the flag only if the list was not edited again while pushing. */
  markTodosPushed(pageId: string, pushed: Todos): void {
    this.data.notionTodosPageId = pageId;
    this.data.todosDirty = !sameTodos(pushed, this.data.todos);
    this.changed();
  }

  // ---- obsidian ----------------------------------------------------------

  /** Turning sync on queues everything for the vault; turning it off stops tracking. */
  setObsidianTracking(enabled: boolean): void {
    if (enabled === this.data.obsidianTracking) return;
    this.data.obsidianTracking = enabled;
    if (enabled) {
      this.data.obsidianDirty = Object.keys(this.data.records);
      this.data.obsidianLikesDirty = Object.keys(this.data.quoteLikes).length > 0;
      this.data.obsidianSeen = {};
    } else {
      this.data.obsidianDirty = [];
      this.data.obsidianLikesDirty = false;
    }
    this.changed();
  }

  obsidianDirtyRecords(): SessionRecord[] {
    return this.data.obsidianDirty.flatMap((id) => {
      const r = this.data.records[id];
      return r ? [r] : [];
    });
  }

  /** Clears the flag only if the record was not edited again while writing. */
  markObsidianWritten(id: string, writtenUpdatedAt: number): void {
    const current = this.data.records[id];
    if (!current || current.updatedAt === writtenUpdatedAt) {
      this.data.obsidianDirty = this.data.obsidianDirty.filter((d) => d !== id);
      this.changed();
    }
  }

  markObsidianLikesWritten(): void {
    this.data.obsidianLikesDirty = false;
    this.changed();
  }

  /** Remember what we read so unchanged files are skipped next time. */
  markObsidianSeen(files: Record<string, number>): void {
    if (Object.keys(files).length === 0) return;
    this.data.obsidianSeen = { ...this.data.obsidianSeen, ...files };
    this.changed();
  }

  setLastObsidianSync(at: number): void {
    this.data.lastObsidianSyncAt = at;
    this.changed();
  }

  setCursor(cursor: string | null): void {
    this.data.pullCursor = cursor;
    this.changed();
  }

  setNotionGoalColumns(v: boolean): void {
    this.data.notionGoalColumns = v;
    this.changed();
  }

  setLastSync(at: number): void {
    this.data.lastSyncAt = at;
    this.changed();
  }

  setShared(value: SharedSettings, updatedAt: number, dirty: boolean): void {
    this.data.shared = { ...this.data.shared, value, updatedAt, dirty };
    // Settings that came from Notion still have to reach the vault's settings note.
    this.changed(dirty || this.data.obsidianTracking);
  }

  /** Remote settings were newer: adopt without queueing a push. */
  adoptRemoteShared(value: SharedSettings, updatedAt: number): void {
    this.setShared(value, updatedAt, false);
  }

  markSharedPushed(updatedAt: number, notionPageId: string): void {
    this.data.shared = {
      ...this.data.shared,
      notionPageId,
      dirty: this.data.shared.updatedAt === updatedAt ? false : this.data.shared.dirty,
    };
    this.changed();
  }

  /** Forget everything tied to a Notion workspace (used when the page is changed). */
  resetSyncLinks(): void {
    this.data.notionPageIds = {};
    this.data.pullCursor = null;
    this.data.notionGoalColumns = false;
    this.data.shared.notionPageId = null;
    // Everything must be pushed to the new place.
    this.data.dirty = Object.keys(this.data.records);
    this.data.shared.dirty = true;
    this.data.notionLikesPageId = null;
    this.data.quoteLikesDirty = Object.keys(this.data.quoteLikes).length > 0;
    this.data.notionTodosPageId = null;
    this.data.todosDirty = Object.keys(this.data.todos).length > 0;
    this.changed();
  }

  async flush(): Promise<void> {
    await this.writing;
  }

  /**
   * Saves and tells the listeners. `needsSync` only for something new to send: a sync also writes here
   * (cursor, page ids, "last synced"), and if that asked for a sync, syncing would never stop.
   */
  private changed(needsSync = false): void {
    const payload = JSON.stringify(this.data);
    this.writing = this.writing
      .catch(() => undefined)
      .then(() => this.kv.set(KEY, payload));
    for (const l of [...this.listeners]) l({ needsSync });
  }
}
