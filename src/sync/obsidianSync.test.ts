import { beforeEach, describe, expect, it } from 'vitest';
import { record } from '../core/testUtils';
import { LocalStore } from '../storage/localStore';
import { MemoryKv } from '../storage/kv';
import { ObsidianSync, type ObsidianConfig } from './obsidianSync';
import { parseNote, parseSettingsNote, sessionNotePath, settingsNote, settingsNotePath } from './obsidianNote';
import type { LanguageSetting } from '../i18n';
import { MemoryVault } from './vault';

const FOLDER = 'FocusFlow';
const day = (d: number, h = 9, m = 0) => new Date(2026, 2, d, h, m).getTime();

interface Device {
  store: LocalStore;
  sync: ObsidianSync;
  cfg: ObsidianConfig;
}

async function device(vault: MemoryVault, over: Partial<ObsidianConfig> = {}): Promise<Device> {
  const store = await LocalStore.open(new MemoryKv());
  const cfg: ObsidianConfig = { enabled: true, vaultPath: '/Users/me/Vault', folder: FOLDER, ...over };
  return { store, cfg, sync: new ObsidianSync({ vault, store, getConfig: () => cfg, now: () => 1 }) };
}

describe('ObsidianSync', () => {
  let t: number;
  let vault: MemoryVault;
  beforeEach(() => {
    t = day(15, 12);
    vault = new MemoryVault(() => (t += 1000));
  });

  it('asks for a vault when none is configured or sync is off', async () => {
    const off = await device(vault, { enabled: false });
    expect(await off.sync.syncNow()).toMatchObject({ ok: false, failure: { kind: 'not_configured' } });
    const none = await device(vault, { vaultPath: '  ' });
    expect(await none.sync.syncNow()).toMatchObject({ ok: false, failure: { kind: 'not_configured' } });
  });

  it('reports a missing vault folder (unplugged drive, cloud folder not ready) and writes nothing', async () => {
    const a = await device(vault);
    a.store.saveLocal(record({ id: 'a1' }));
    vault.exists = false;
    const res = await a.sync.syncNow();
    expect(res).toMatchObject({ ok: false, failure: { kind: 'vault_missing' } });
    expect(vault.writes).toEqual([]);
  });

  it('writes one note per session plus the daily note, and turns tracking on', async () => {
    const a = await device(vault);
    a.store.saveLocal(record({ id: 'a1', startedAt: day(15, 9), blockGoal: 'Tenses' }));
    a.store.saveLocal(record({ id: 'a2', startedAt: day(15, 9, 25), kind: 'shortBreak', actualSeconds: 300 }));
    const res = await a.sync.syncNow();
    expect(res.ok).toBe(true);
    expect(res.pushed).toBe(2);
    expect([...vault.files.keys()].sort()).toEqual([
      'FocusFlow/Daily/2026-03-15.md',
      'FocusFlow/Sessions/2026-03-15/0900 Focus a1.md',
      'FocusFlow/Sessions/2026-03-15/0925 Short break a2.md',
    ]);
    expect(a.store.snapshot.obsidianTracking).toBe(true);
    expect(a.store.snapshot.obsidianDirty).toEqual([]);
  });

  it('is idempotent: nothing is rewritten when nothing changed', async () => {
    const a = await device(vault);
    a.store.saveLocal(record({ id: 'a1', startedAt: day(15, 9) }));
    await a.sync.syncNow();
    vault.writes.length = 0;
    const res = await a.sync.syncNow();
    expect(res).toMatchObject({ ok: true, pulled: 0, pushed: 0 });
    expect(vault.writes).toEqual([]);
  });

  it('a second device that shares the vault gets the sessions and goals', async () => {
    const a = await device(vault);
    const b = await device(vault);
    a.store.saveLocal(record({ id: 'a1', startedAt: day(15, 9), cycleGoal: 'Grammar', blockGoal: 'Tenses' }));
    await a.sync.syncNow();
    const res = await b.sync.syncNow();
    expect(res.pulled).toBe(1);
    expect(b.store.snapshot.records.a1).toMatchObject({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
  });

  it('what came from the vault is queued for Notion and not written back to the vault', async () => {
    const a = await device(vault);
    const b = await device(vault);
    a.store.saveLocal(record({ id: 'a1', startedAt: day(15, 9) }));
    await a.sync.syncNow();
    await b.sync.syncNow();
    expect(b.store.snapshot.dirty).toContain('a1');
    expect(b.store.snapshot.obsidianDirty).not.toContain('a1');
  });

  it('a goal edited by hand in Obsidian comes back into the app', async () => {
    const a = await device(vault);
    const r = record({ id: 'a1', startedAt: day(15, 9), blockGoal: 'Tenses', updatedAt: 100 });
    a.store.saveLocal(r);
    await a.sync.syncNow();
    const rel = sessionNotePath(FOLDER, r);
    vault.edit(rel, (c) => c.replace('block_goal: "Tenses"', 'block_goal: "Articles and prepositions"'));
    await a.sync.syncNow();
    expect(a.store.snapshot.records.a1?.blockGoal).toBe('Articles and prepositions');
    expect(a.store.snapshot.dirty).toContain('a1'); // and on to Notion
  });

  it('"deleted: true" typed in Obsidian deletes the session in the app', async () => {
    const a = await device(vault);
    const r = record({ id: 'a1', startedAt: day(15, 9), updatedAt: 100 });
    a.store.saveLocal(r);
    await a.sync.syncNow();
    vault.edit(sessionNotePath(FOLDER, r), (c) => c.replace('deleted: false', 'deleted: true'));
    await a.sync.syncNow();
    expect(a.store.snapshot.records.a1?.deleted).toBe(true);
  });

  it('a deletion made in the app updates the note, keeps the user\'s own notes and the daily note drops it', async () => {
    const a = await device(vault);
    const r = record({ id: 'a1', startedAt: day(15, 9), updatedAt: 100 });
    a.store.saveLocal(r);
    await a.sync.syncNow();
    const rel = sessionNotePath(FOLDER, r);
    vault.edit(rel, (c) => `${c}\nMy private reflection.\n`);
    await a.sync.syncNow(); // pulls the (unchanged) edit
    a.store.softDelete('a1', 5000);
    await a.sync.syncNow();
    const note = vault.files.get(rel)!.content;
    expect(note).toContain('deleted: true');
    expect(note).toContain('My private reflection.');
    expect(vault.files.get('FocusFlow/Daily/2026-03-15.md')!.content).not.toContain('09:00');
  });

  it('a note that arrives late with an OLD timestamp (iCloud / Obsidian Sync) is still imported', async () => {
    const a = await device(vault);
    const b = await device(vault);
    a.store.saveLocal(record({ id: 'early', startedAt: day(15, 9), updatedAt: 100 }));
    await a.sync.syncNow();
    await b.sync.syncNow(); // b is now "caught up"
    // another device's note lands later but carries an old modification time
    vault.files.set('FocusFlow/Sessions/2026-03-14/0900 Focus late0001.md', {
      content: `---\nfocusflow: session\nid: "late0001"\ntype: focus\nstarted: 2026-03-14T09:00:00.000Z\nended: 2026-03-14T09:25:00.000Z\nplanned_seconds: 1500\nactual_seconds: 1500\ncompleted: true\ndeleted: false\nupdated: 50\n---\nbody\n`,
      modifiedMs: 1,
    });
    await b.sync.syncNow();
    expect(b.store.snapshot.records.late0001).toBeDefined();
  });

  it('a note that disappears is NOT treated as a deletion', async () => {
    const a = await device(vault);
    const r = record({ id: 'a1', startedAt: day(15, 9) });
    a.store.saveLocal(r);
    await a.sync.syncNow();
    vault.files.delete(sessionNotePath(FOLDER, r));
    await a.sync.syncNow();
    expect(a.store.snapshot.records.a1?.deleted).toBe(false);
  });

  it('ignores other notes in the folder and malformed FocusFlow notes', async () => {
    const a = await device(vault);
    vault.files.set('FocusFlow/Sessions/readme.md', { content: '# My own file', modifiedMs: 5 });
    vault.files.set('FocusFlow/Sessions/bad.md', { content: '---\nfocusflow: session\nid: "x"\n---\n', modifiedMs: 5 });
    const res = await a.sync.syncNow();
    expect(res).toMatchObject({ ok: true, pulled: 0 });
    expect(a.store.allRecords()).toEqual([]);
  });

  it('only touches its own folder', async () => {
    const a = await device(vault);
    vault.files.set('Daily notes/2026-03-15.md', { content: 'mine', modifiedMs: 1 });
    a.store.saveLocal(record({ id: 'a1', startedAt: day(15, 9) }));
    await a.sync.syncNow();
    expect(vault.files.get('Daily notes/2026-03-15.md')?.content).toBe('mine');
    expect([...vault.writes].every((w) => w.startsWith('FocusFlow/'))).toBe(true);
  });

  it('a write failure is reported, nothing is lost, and the next sync completes it', async () => {
    const a = await device(vault);
    a.store.saveLocal(record({ id: 'a1', startedAt: day(15, 9) }));
    vault.failWrites = 1;
    const res = await a.sync.syncNow();
    expect(res.ok).toBe(false);
    expect(res.failure?.message).toMatch(/not allowed|permission/i);
    expect(a.store.snapshot.obsidianDirty).toEqual(['a1']);
    expect((await a.sync.syncNow()).ok).toBe(true);
    expect(a.store.snapshot.obsidianDirty).toEqual([]);
  });

  it('does not lose a record edited while its note was being written', async () => {
    const a = await device(vault);
    a.store.saveLocal(record({ id: 'a1', startedAt: day(15, 9), updatedAt: 1 }));
    const orig = vault.write.bind(vault);
    let edited = false;
    vault.write = async (root, rel, content) => {
      await orig(root, rel, content);
      if (!edited && rel.includes('/Sessions/')) {
        edited = true;
        a.store.saveLocal({ ...a.store.snapshot.records.a1!, blockGoal: 'later', updatedAt: 2 });
      }
    };
    await a.sync.syncNow();
    expect(a.store.snapshot.obsidianDirty).toEqual(['a1']);
    await a.sync.syncNow();
    expect(a.store.snapshot.obsidianDirty).toEqual([]);
    expect(parseNote(vault.files.get(sessionNotePath(FOLDER, a.store.snapshot.records.a1!))!.content)?.record.blockGoal).toBe('later');
  });

  it('writes the liked quotes note when likes change, and not otherwise', async () => {
    const a = await device(vault);
    a.store.setObsidianTracking(true);
    a.store.setQuoteLike('q001', true, 100);
    await a.sync.syncNow();
    expect(vault.files.get('FocusFlow/Liked quotes.md')?.content).toContain('count: 1');
    vault.writes.length = 0;
    await a.sync.syncNow();
    expect(vault.writes).toEqual([]);
  });

  it('shares one run between concurrent calls', async () => {
    const a = await device(vault);
    a.store.saveLocal(record({ id: 'a1', startedAt: day(15, 9) }));
    const [r1, r2] = await Promise.all([a.sync.syncNow(), a.sync.syncNow()]);
    expect(r1).toBe(r2);
    expect(vault.writes.filter((w) => w.includes('/Sessions/'))).toHaveLength(1);
  });

  it('turning Obsidian on later exports the whole history', async () => {
    const a = await device(vault, { enabled: false });
    a.store.saveLocal(record({ id: 'old1', startedAt: day(1, 9) }));
    a.store.saveLocal(record({ id: 'old2', startedAt: day(2, 9) }));
    expect(a.store.snapshot.obsidianDirty).toEqual([]); // not tracked while off
    a.cfg.enabled = true;
    const res = await a.sync.syncNow();
    expect(res.pushed).toBe(2);
    expect([...vault.files.keys()].filter((k) => k.includes('/Sessions/'))).toHaveLength(2);
  });
});

describe('ObsidianSync language note', () => {
  const rel = settingsNotePath(FOLDER);
  let t: number;
  let vault: MemoryVault;

  /** A device whose app language is held in a plain variable, like the shared setting. */
  async function langDevice(value: LanguageSetting, updatedAt: number) {
    const store = await LocalStore.open(new MemoryKv());
    const lang = { value, updatedAt };
    const adopted: Array<[LanguageSetting, number]> = [];
    const cfg: ObsidianConfig = { enabled: true, vaultPath: '/Users/me/Vault', folder: FOLDER };
    const sync = new ObsidianSync({
      vault,
      store,
      getConfig: () => cfg,
      now: () => 1,
      language: {
        get: () => ({ value: lang.value, updatedAt: lang.updatedAt }),
        adopt: (v, at) => {
          adopted.push([v, at]);
          lang.value = v;
          lang.updatedAt = at;
        },
      },
    });
    return { sync, lang, adopted };
  }

  beforeEach(() => {
    t = day(15, 12);
    vault = new MemoryVault(() => (t += 1000));
  });

  it('writes the language into the vault the first time', async () => {
    const a = await langDevice('ru', 5000);
    const res = await a.sync.syncNow();
    expect(res.ok).toBe(true);
    expect(parseSettingsNote(vault.files.get(rel)!.content)).toEqual({ language: 'ru', updatedAt: 5000 });
  });

  it('another device that shares the vault adopts the newer language', async () => {
    const a = await langDevice('uz', 9_000_000_000_000);
    await a.sync.syncNow();
    const b = await langDevice('en', 1000);
    await b.sync.syncNow();
    expect(b.adopted).toHaveLength(1);
    expect(b.lang.value).toBe('uz');
  });

  it('a hand edit in Obsidian wins over an older app setting', async () => {
    const a = await langDevice('en', 1000);
    await a.sync.syncNow();
    t += 60_000;
    vault.files.set(rel, { content: '---\nfocusflow: settings\nlanguage: ru\n---\n# hand edited\n', modifiedMs: t });
    await a.sync.syncNow();
    expect(a.lang.value).toBe('ru');
  });

  it('a newer app setting overwrites an older note', async () => {
    vault.files.set(rel, { content: settingsNote('ru', day(1)), modifiedMs: day(1) });
    const a = await langDevice('uz', day(20));
    await a.sync.syncNow();
    expect(a.adopted).toEqual([]);
    expect(parseSettingsNote(vault.files.get(rel)!.content)?.language).toBe('uz');
  });

  it('writes nothing when both sides already agree', async () => {
    const a = await langDevice('ru', 5000);
    await a.sync.syncNow();
    const writes = vault.writes.length;
    await a.sync.syncNow();
    expect(vault.writes.length).toBe(writes);
    expect(a.adopted).toEqual([]);
  });

  it('never touches a file at that path that is not ours', async () => {
    vault.files.set(rel, { content: '# my own notes about settings', modifiedMs: day(1) });
    const a = await langDevice('ru', day(20));
    await a.sync.syncNow();
    expect(vault.files.get(rel)!.content).toBe('# my own notes about settings');
    expect(a.adopted).toEqual([]);
  });

  it('leaves the vault alone when the app does not offer a language', async () => {
    const a = await device(vault);
    await a.sync.syncNow();
    expect(vault.files.has(rel)).toBe(false);
  });
});
