export interface TimerApi {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export const realTimers: TimerApi = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>),
};

export interface SyncSchedulerDeps {
  runSync: () => Promise<unknown>;
  isConfigured: () => boolean;
  /** A sync is running now (started by anyone, e.g. the Sync button). */
  isSyncing: () => boolean;
  getPolicy: () => { syncOnChange: boolean; syncIntervalMinutes: number };
  timers?: TimerApi;
  /** Wait before pushing after a change, so bursts collapse into one sync. */
  debounceMs?: number;
}

/** Decides *when* to sync: after changes (debounced), on a schedule, and when back online. */
export class SyncScheduler {
  private readonly timers: TimerApi;
  private readonly debounceMs: number;
  private debounce: unknown = null;
  private interval: unknown = null;
  private started = false;

  constructor(private readonly deps: SyncSchedulerDeps) {
    this.timers = deps.timers ?? realTimers;
    this.debounceMs = deps.debounceMs ?? 3000;
  }

  start(): void {
    this.started = true;
    this.reschedule();
    this.trigger(); // catch up on launch
  }

  stop(): void {
    this.started = false;
    if (this.debounce !== null) this.timers.clearTimeout(this.debounce);
    if (this.interval !== null) this.timers.clearInterval(this.interval);
    this.debounce = null;
    this.interval = null;
  }

  /** Call whenever local data changed. */
  notifyChange(): void {
    if (!this.started || !this.deps.getPolicy().syncOnChange) return;
    if (this.debounce !== null) this.timers.clearTimeout(this.debounce);
    this.debounce = this.timers.setTimeout(() => {
      this.debounce = null;
      this.trigger();
    }, this.debounceMs);
  }

  /** Call when the interval setting changed. */
  reschedule(): void {
    if (this.interval !== null) this.timers.clearInterval(this.interval);
    this.interval = null;
    const minutes = this.deps.getPolicy().syncIntervalMinutes;
    if (!this.started || minutes <= 0) return;
    this.interval = this.timers.setInterval(() => this.trigger(), minutes * 60_000);
  }

  onOnline(): void {
    if (this.started) this.trigger();
  }

  private trigger(): void {
    if (!this.deps.isConfigured()) return;
    if (!this.deps.isSyncing()) {
      void this.deps.runSync();
      return;
    }
    // Asking now only joins the running sync, which may be past the point where it would notice the
    // latest change. Wait for it, then sync once more (several requests share that one run).
    void this.deps.runSync().then(() => {
      if (this.started && this.deps.isConfigured()) void this.deps.runSync();
    });
  }
}
