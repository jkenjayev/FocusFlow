/** File access to an Obsidian vault, behind a port so the sync logic is testable. */
export interface VaultFile {
  /** Path relative to the vault root, with forward slashes. */
  rel: string;
  modifiedMs: number;
}

export interface VaultStatus {
  exists: boolean;
  isDir: boolean;
  /** Contains a `.obsidian` folder, i.e. looks like a real vault. */
  hasObsidian: boolean;
}

export interface VaultPort {
  check(root: string): Promise<VaultStatus>;
  /** All `.md` files below `dir` (relative to the vault root). Missing folder = empty list. */
  list(root: string, dir: string): Promise<VaultFile[]>;
  read(root: string, rel: string): Promise<string>;
  write(root: string, rel: string, content: string): Promise<void>;
}

/** In-memory vault for tests and the browser preview. `clock` stamps writes. */
export class MemoryVault implements VaultPort {
  readonly files = new Map<string, { content: string; modifiedMs: number }>();
  exists = true;
  hasObsidian = true;
  /** Make the next write fail (e.g. disk full, permissions). */
  failWrites = 0;
  writes: string[] = [];
  constructor(public clock: () => number = () => Date.now()) {}

  async check(): Promise<VaultStatus> {
    return { exists: this.exists, isDir: this.exists, hasObsidian: this.exists && this.hasObsidian };
  }
  async list(_root: string, dir: string): Promise<VaultFile[]> {
    if (!this.exists) throw new Error('vault folder not found');
    const prefix = dir.endsWith('/') ? dir : `${dir}/`;
    return [...this.files.entries()]
      .filter(([rel]) => rel.startsWith(prefix) && rel.endsWith('.md'))
      .map(([rel, f]) => ({ rel, modifiedMs: f.modifiedMs }));
  }
  async read(_root: string, rel: string): Promise<string> {
    const f = this.files.get(rel);
    if (!f) throw new Error(`no such file: ${rel}`);
    return f.content;
  }
  async write(_root: string, rel: string, content: string): Promise<void> {
    if (!this.exists) throw new Error('vault folder not found');
    if (this.failWrites > 0) {
      this.failWrites -= 1;
      throw new Error('permission denied');
    }
    this.files.set(rel, { content, modifiedMs: this.clock() });
    this.writes.push(rel);
  }
  /** Simulates the user editing a note in Obsidian. */
  edit(rel: string, change: (content: string) => string): void {
    const f = this.files.get(rel)!;
    this.files.set(rel, { content: change(f.content), modifiedMs: this.clock() });
  }
}
