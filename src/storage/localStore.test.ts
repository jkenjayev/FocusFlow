import { describe, expect, it } from 'vitest';
import { record } from '../core/testUtils';
import { MemoryKv } from './kv';
import { LocalStore } from './localStore';

describe('LocalStore', () => {
  it('persists records and the outbox across restarts', async () => {
    const kv = new MemoryKv();
    const a = await LocalStore.open(kv);
    a.saveLocal(record({ id: 'r1' }));
    await a.flush();
    const b = await LocalStore.open(kv);
    expect(b.allRecords().map((r) => r.id)).toEqual(['r1']);
    expect(b.dirtyRecords().map((r) => r.id)).toEqual(['r1']);
  });

  it('starts empty when the file is corrupt instead of crashing', async () => {
    const kv = new MemoryKv();
    await kv.set('data.json', '{ not json');
    expect((await LocalStore.open(kv)).allRecords()).toEqual([]);
  });

  it('sanitises tampered settings on load', async () => {
    const kv = new MemoryKv();
    await kv.set('data.json', JSON.stringify({ version: 1, shared: { value: { focusMinutes: 100000 }, updatedAt: 1, dirty: false } }));
    expect((await LocalStore.open(kv)).snapshot.shared.value.focusMinutes).toBe(180);
  });

  it('keeps records sorted by start time', async () => {
    const s = await LocalStore.open(new MemoryKv());
    s.saveLocal(record({ id: 'late', startedAt: 2000 }));
    s.saveLocal(record({ id: 'early', startedAt: 1000 }));
    expect(s.allRecords().map((r) => r.id)).toEqual(['early', 'late']);
  });

  it('remote wins only when newer and cancels the stale outbox entry', async () => {
    const s = await LocalStore.open(new MemoryKv());
    s.saveLocal(record({ id: 'x', updatedAt: 100, actualSeconds: 1 }));
    expect(s.mergeRemote([record({ id: 'x', updatedAt: 100, actualSeconds: 2 })])).toBe(0);
    expect(s.snapshot.records.x?.actualSeconds).toBe(1);
    expect(s.mergeRemote([record({ id: 'x', updatedAt: 200, actualSeconds: 3 })])).toBe(1);
    expect(s.dirtyRecords()).toHaveLength(0);
  });

  it('notifies subscribers on change', async () => {
    const s = await LocalStore.open(new MemoryKv());
    let n = 0;
    s.subscribe(() => n++);
    s.saveLocal(record());
    expect(n).toBe(1);
  });

  it('soft delete keeps the record and queues it', async () => {
    const s = await LocalStore.open(new MemoryKv());
    s.saveLocal(record({ id: 'x', updatedAt: 1 }));
    s.markPushed('x', 1, 'page-1');
    s.softDelete('x', 50);
    expect(s.snapshot.records.x).toMatchObject({ deleted: true, updatedAt: 50 });
    expect(s.dirtyRecords()).toHaveLength(1);
  });

  describe('quotes and likes', () => {
    it('likes persist, are marked for sync, and un-likes are tombstones', async () => {
      const kv = new MemoryKv();
      const a = await LocalStore.open(kv);
      a.setQuoteLike('q001', true, 100);
      expect(a.snapshot.quoteLikes).toEqual({ q001: 100 });
      expect(a.snapshot.quoteLikesDirty).toBe(true);
      a.setQuoteLike('q001', false, 200);
      expect(a.snapshot.quoteLikes).toEqual({ q001: -200 });
      await a.flush();
      expect((await LocalStore.open(kv)).snapshot.quoteLikes).toEqual({ q001: -200 });
    });

    it('liking an unknown quote or repeating a state changes nothing', async () => {
      const a = await LocalStore.open(new MemoryKv());
      a.setQuoteLike('q99999', true, 1);
      expect(a.snapshot.quoteLikes).toEqual({});
      a.setQuoteLike('q001', true, 100);
      a.markLikesPushed('page-1');
      a.setQuoteLike('q001', true, 100);
      expect(a.snapshot.quoteLikesDirty).toBe(false);
    });

    it('merging remote likes: newest wins and newer local state stays queued', async () => {
      const a = await LocalStore.open(new MemoryKv());
      a.setQuoteLike('q001', true, 500);
      expect(a.mergeRemoteLikes({ q001: 100, q002: 50 })).toBe(true);
      expect(a.snapshot.quoteLikes).toEqual({ q001: 500, q002: 50 });
      expect(a.snapshot.quoteLikesDirty).toBe(true); // local q001 is newer than remote
      expect(a.mergeRemoteLikes({ q001: 500, q002: 50 })).toBe(false);
      expect(a.snapshot.quoteLikesDirty).toBe(false);
    });

    it('remembers recently shown quotes and tolerates a corrupt list on load', async () => {
      const kv = new MemoryKv();
      const a = await LocalStore.open(kv);
      a.rememberQuote('q005');
      a.rememberQuote('q006');
      a.rememberQuote('q005');
      expect(a.snapshot.recentQuotes).toEqual(['q006', 'q005']);
      await kv.set('data.json', JSON.stringify({ version: 1, recentQuotes: [1, 'q001', null], quoteLikes: { evil: 1, q001: 5 } }));
      const b = await LocalStore.open(kv);
      expect(b.snapshot.recentQuotes).toEqual(['q001']);
      expect(b.snapshot.quoteLikes).toEqual({ q001: 5 });
    });
  });

  describe('Obsidian bookkeeping', () => {
    it('nothing is tracked until Obsidian sync is switched on, then everything is queued', async () => {
      const s = await LocalStore.open(new MemoryKv());
      s.saveLocal(record({ id: 'a' }));
      expect(s.snapshot.obsidianDirty).toEqual([]);
      s.setQuoteLike('q001', true, 5);
      s.setObsidianTracking(true);
      expect(s.snapshot.obsidianDirty).toEqual(['a']);
      expect(s.snapshot.obsidianLikesDirty).toBe(true);
      s.saveLocal(record({ id: 'b' }));
      expect(s.snapshot.obsidianDirty).toEqual(['a', 'b']);
    });

    it('turning it off clears the queue so it cannot grow unseen', async () => {
      const s = await LocalStore.open(new MemoryKv());
      s.setObsidianTracking(true);
      s.saveLocal(record({ id: 'a' }));
      s.setObsidianTracking(false);
      expect(s.snapshot.obsidianDirty).toEqual([]);
      s.saveLocal(record({ id: 'b' }));
      expect(s.snapshot.obsidianDirty).toEqual([]);
    });

    it('does not clear the flag if the record changed while the note was being written', async () => {
      const s = await LocalStore.open(new MemoryKv());
      s.setObsidianTracking(true);
      s.saveLocal(record({ id: 'a', updatedAt: 1 }));
      s.saveLocal(record({ id: 'a', updatedAt: 2 }));
      s.markObsidianWritten('a', 1);
      expect(s.snapshot.obsidianDirty).toEqual(['a']);
      s.markObsidianWritten('a', 2);
      expect(s.snapshot.obsidianDirty).toEqual([]);
    });

    it('records from Notion are queued for the vault, records from the vault for Notion, never echoed back', async () => {
      const s = await LocalStore.open(new MemoryKv());
      s.setObsidianTracking(true);
      s.mergeRemote([record({ id: 'n1', updatedAt: 10 })], 'notion');
      expect(s.snapshot.obsidianDirty).toContain('n1');
      expect(s.snapshot.dirty).not.toContain('n1');
      s.mergeRemote([record({ id: 'o1', updatedAt: 10 })], 'obsidian');
      expect(s.snapshot.dirty).toContain('o1');
      expect(s.snapshot.obsidianDirty).not.toContain('o1');
    });
  });
});
