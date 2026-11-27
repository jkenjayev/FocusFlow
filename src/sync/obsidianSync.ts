import { sanitizeGoal } from '../core/goals';
import type { SessionRecord } from '../core/types';
import type { LocalStore } from '../storage/localStore';
import { dailyNote, dailyNotePath, likesNote, likesNotePath, parseNote, recordToNote, sessionDay, sessionNotePath } from './obsidianNote';
import type { VaultPort } from './vault';

export type ObsidianFailureKind = 'not_configured' | 'vault_missing' | 'error';

export interface ObsidianResult {
  ok: boolean;
  pulled: number;
  pushed: number;
  failure?: { kind: ObsidianFailureKind; message: string };
}

export interface ObsidianConfig {
  enabled: boolean;
  /** Absolute path of the vault on this device. */
  vaultPath: string;
  /** Folder inside the vault that FocusFlow owns, e.g. "FocusFlow". */
  folder: string;
}

export interface ObsidianDeps {
  vault: VaultPort;
  store: LocalStore;
  getConfig: () => ObsidianConfig;
  now?: () => number;
}

/**
 * Two-way sync with an Obsidian vault, one Markdown note per session:
 * - writes `<folder>/Sessions/<day>/<time> <type> <id>.md` (front matter = data, body = your notes)
 * - reads the folder back, so notes created on other devices (Obsidian Sync, iCloud, Git) and
 *   edits you make in Obsidian (goals, `deleted: true`) merge into the app
 * - regenerates `<folder>/Daily/<day>.md` and `<folder>/Liked quotes.md`
 * A missing file is never treated as a deletion: use `deleted: true` (or delete in the app).
 */
export class ObsidianSync {
  private inflight: Promise<ObsidianResult> | null = null;
  private readonly now: () => number;

  constructor(private readonly d: ObsidianDeps) {
    this.now = d.now ?? (() => Date.now());
  }

  syncNow(): Promise<ObsidianResult> {
    if (this.inflight) return this.inflight;
    const run = this.run().finally(() => {
      this.inflight = null;
    });
    this.inflight = run;
    return run;
  }

  private async run(): Promise<ObsidianResult> {
    const cfg = this.d.getConfig();
    if (!cfg.enabled || cfg.vaultPath.trim() === '') {
      return { ok: false, pulled: 0, pushed: 0, failure: { kind: 'not_configured', message: 'Choose your Obsidian vault folder first.' } };
    }
    let pulled = 0;
    let pushed = 0;
    try {
      const status = await this.d.vault.check(cfg.vaultPath);
      if (!status.exists || !status.isDir) {
        return { ok: false, pulled, pushed, failure: { kind: 'vault_missing', message: 'The vault folder was not found. Is the drive or sync folder available?' } };
      }
      this.d.store.setObsidianTracking(true);
      pulled += await this.pull(cfg);
      pushed += await this.push(cfg);
      this.d.store.setLastObsidianSync(this.now());
      return { ok: true, pulled, pushed };
    } catch (e) {
      return { ok: false, pulled, pushed, failure: { kind: 'error', message: friendly(e) } };
    }
  }

  // ---- vault -> app ------------------------------------------------------------------

  private async pull(cfg: ObsidianConfig): Promise<number> {
    const { vault, store } = this.d;
    const files = await vault.list(cfg.vaultPath, `${cfg.folder}/Sessions`);
    const seen = store.snapshot.obsidianSeen;
    const changedFiles = files.filter((f) => seen[f.rel] !== f.modifiedMs);
    const candidates: SessionRecord[] = [];
    const nowSeen: Record<string, number> = {};
    // Records with a local change still waiting to be written are newer than their note: never import those.
    const pending = new Set(store.snapshot.obsidianDirty);

    for (const f of changedFiles) {
      let text: string;
      try {
        text = await vault.read(cfg.vaultPath, f.rel);
      } catch {
        continue; // vanished or still being written by a sync tool: try again next time
      }
      nowSeen[f.rel] = f.modifiedMs;
      const parsed = parseNote(text);
      if (!parsed) continue; // someone else's note in our folder
      if (pending.has(parsed.record.id)) continue;
      const merged = this.fromNote(parsed.record, f.modifiedMs);
      if (merged) candidates.push(merged);
    }
    const n = store.mergeRemote(candidates, 'obsidian');
    store.markObsidianSeen(nowSeen);
    return n;
  }

  /**
   * Decides what a note means for the local record:
   * unknown id -> new; note stamped newer -> replace; otherwise only hand edits of the editable
   * fields (goals, deleted) count, stamped with the file time so they win over the older local copy.
   */
  private fromNote(note: SessionRecord, fileMtime: number): SessionRecord | null {
    const local = this.d.store.snapshot.records[note.id];
    if (!local) return note;
    if (note.updatedAt > local.updatedAt) return note;
    const same =
      sanitizeGoal(note.cycleGoal) === sanitizeGoal(local.cycleGoal) &&
      sanitizeGoal(note.blockGoal) === sanitizeGoal(local.blockGoal) &&
      note.deleted === local.deleted;
    if (same || fileMtime <= local.updatedAt) return null;
    const { cycleGoal: _c, blockGoal: _b, ...rest } = local;
    return {
      ...rest,
      deleted: note.deleted,
      ...(note.cycleGoal ? { cycleGoal: note.cycleGoal } : {}),
      ...(note.blockGoal ? { blockGoal: note.blockGoal } : {}),
      updatedAt: Math.max(local.updatedAt + 1, fileMtime),
    };
  }

  // ---- app -> vault ------------------------------------------------------------------

  private async push(cfg: ObsidianConfig): Promise<number> {
    const { vault, store } = this.d;
    let pushed = 0;
    const days = new Set<string>();
    const existing = new Map((await vault.list(cfg.vaultPath, `${cfg.folder}/Sessions`)).map((f) => [f.rel, f.modifiedMs]));

    for (const r of store.obsidianDirtyRecords()) {
      const rel = sessionNotePath(cfg.folder, r);
      let body: string | undefined;
      if (existing.has(rel)) {
        try {
          body = parseNote(await vault.read(cfg.vaultPath, rel))?.body; // keep the user's own notes
        } catch {
          body = undefined;
        }
      }
      await vault.write(cfg.vaultPath, rel, recordToNote(r, cfg.folder, body));
      store.markObsidianWritten(r.id, r.updatedAt);
      days.add(sessionDay(r));
      pushed += 1;
    }

    const all = Object.values(store.snapshot.records);
    for (const day of days) {
      await vault.write(cfg.vaultPath, dailyNotePath(cfg.folder, day), dailyNote(day, all));
    }
    if (store.snapshot.obsidianLikesDirty) {
      await vault.write(cfg.vaultPath, likesNotePath(cfg.folder), likesNote(store.snapshot.quoteLikes));
      store.markObsidianLikesWritten();
      pushed += 1;
    }
    return pushed;
  }
}

function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/permission|denied|not permitted|operation not permitted/i.test(m)) {
    return 'FocusFlow is not allowed to write to the vault folder. Check macOS permissions (System Settings → Privacy & Security → Files and Folders).';
  }
  return m || 'Obsidian sync failed.';
}
