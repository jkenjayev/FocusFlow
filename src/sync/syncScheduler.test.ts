import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SyncScheduler, type TimerApi } from './syncScheduler';

class FakeTimers implements TimerApi {
  now = 0;
  private id = 0;
  private timeouts = new Map<number, { at: number; fn: () => void }>();
  private intervals = new Map<number, { every: number; next: number; fn: () => void }>();
  setTimeout(fn: () => void, ms: number) {
    const id = ++this.id;
    this.timeouts.set(id, { at: this.now + ms, fn });
    return id;
  }
  clearTimeout(h: unknown) {
    this.timeouts.delete(h as number);
  }
  setInterval(fn: () => void, ms: number) {
    const id = ++this.id;
    this.intervals.set(id, { every: ms, next: this.now + ms, fn });
    return id;
  }
  clearInterval(h: unknown) {
    this.intervals.delete(h as number);
  }
  advance(ms: number) {
    const end = this.now + ms;
    for (;;) {
      const due = [
        ...[...this.timeouts.entries()].map(([id, t]) => ({ at: t.at, run: () => { this.timeouts.delete(id); t.fn(); } })),
        ...[...this.intervals.values()].map((i) => ({ at: i.next, run: () => { i.next += i.every; i.fn(); } })),
      ].filter((d) => d.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.now = due.at;
      due.run();
    }
    this.now = end;
  }
}

describe('SyncScheduler', () => {
  let timers: FakeTimers;
  let runSync: ReturnType<typeof vi.fn>;
  let policy: { syncOnChange: boolean; syncIntervalMinutes: number };
  let configured: boolean;
  let syncing: boolean;
  const make = () =>
    new SyncScheduler({ runSync: runSync as () => Promise<unknown>, isConfigured: () => configured, isSyncing: () => syncing, getPolicy: () => policy, timers, debounceMs: 3000 });

  beforeEach(() => {
    timers = new FakeTimers();
    runSync = vi.fn(async () => undefined);
    policy = { syncOnChange: true, syncIntervalMinutes: 60 };
    configured = true;
    syncing = false;
  });

  it('syncs once on start to catch up', () => {
    make().start();
    expect(runSync).toHaveBeenCalledTimes(1);
  });

  it('does nothing until Notion is configured', () => {
    configured = false;
    const s = make();
    s.start();
    s.notifyChange();
    timers.advance(10 * 60_000);
    expect(runSync).not.toHaveBeenCalled();
  });

  it('debounces bursts of changes into one sync', () => {
    const s = make();
    s.start();
    runSync.mockClear();
    s.notifyChange();
    timers.advance(1000);
    s.notifyChange();
    timers.advance(1000);
    s.notifyChange();
    timers.advance(2999);
    expect(runSync).not.toHaveBeenCalled();
    timers.advance(1);
    expect(runSync).toHaveBeenCalledTimes(1);
  });

  it('skips change-triggered sync when syncOnChange is off', () => {
    policy.syncOnChange = false;
    const s = make();
    s.start();
    runSync.mockClear();
    s.notifyChange();
    timers.advance(60_000);
    expect(runSync).not.toHaveBeenCalled();
  });

  it('syncs on the configured interval (hourly, daily, weekly)', () => {
    for (const [minutes, label] of [[60, 'hour'], [1440, 'day'], [10080, 'week']] as const) {
      timers = new FakeTimers();
      runSync = vi.fn(async () => undefined);
      policy = { syncOnChange: false, syncIntervalMinutes: minutes };
      make().start();
      runSync.mockClear();
      timers.advance(minutes * 60_000 - 1);
      expect(runSync, `before 1 ${label}`).not.toHaveBeenCalled();
      timers.advance(1);
      expect(runSync, `after 1 ${label}`).toHaveBeenCalledTimes(1);
    }
  });

  it('manual-only (0) schedules nothing', () => {
    policy = { syncOnChange: false, syncIntervalMinutes: 0 };
    make().start();
    runSync.mockClear();
    timers.advance(30 * 24 * 60 * 60_000);
    expect(runSync).not.toHaveBeenCalled();
  });

  it('reschedule applies a changed interval', () => {
    policy = { syncOnChange: false, syncIntervalMinutes: 0 };
    const s = make();
    s.start();
    runSync.mockClear();
    policy.syncIntervalMinutes = 15;
    s.reschedule();
    timers.advance(15 * 60_000);
    expect(runSync).toHaveBeenCalledTimes(1);
  });

  it('syncs when the network comes back', () => {
    const s = make();
    s.start();
    runSync.mockClear();
    s.onOnline();
    expect(runSync).toHaveBeenCalledTimes(1);
  });

  it('stop cancels timers', () => {
    const s = make();
    s.start();
    s.notifyChange();
    s.stop();
    runSync.mockClear();
    timers.advance(2 * 60 * 60_000);
    expect(runSync).not.toHaveBeenCalled();
  });

  describe('a change while a sync is running', () => {
    let finish: () => void;
    beforeEach(() => {
      runSync = vi.fn(() => new Promise<void>((r) => { finish = r; }));
    });

    it('is followed by one more sync, after the running one', async () => {
      const s = make();
      s.start();
      syncing = true;
      s.notifyChange();
      timers.advance(3000);
      expect(runSync).toHaveBeenCalledTimes(2); // joined the running one
      syncing = false;
      finish();
      await Promise.resolve();
      await Promise.resolve();
      expect(runSync).toHaveBeenCalledTimes(3);
    });

    it('does not sync again once stopped', async () => {
      const s = make();
      s.start();
      syncing = true;
      s.notifyChange();
      timers.advance(3000);
      s.stop();
      finish();
      await Promise.resolve();
      await Promise.resolve();
      expect(runSync).toHaveBeenCalledTimes(2);
    });
  });
});
