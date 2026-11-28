import { isLoggable, sessionEventTitle, type CalendarAccess, type CalendarEvent, type CalendarInfo } from '../core/calendar';
import type { DeviceSettings, SessionRecord } from '../core/types';
import type { CalendarPort } from '../platform/ports';
import { readJson, writeJson, type KeyValueStore } from '../storage/kv';

const PENDING_KEY = 'calendar-pending.json';
/** Upcoming events are re-read this often (and whenever a setting that affects them changes). */
export const REFRESH_EVERY_MS = 5 * 60_000;
const LOOKAHEAD_MS = 24 * 3_600_000;
const MAX_PENDING = 100;
/** A block that still cannot be written after this many tries is dropped (read-only or deleted calendar). */
const MAX_ATTEMPTS = 5;

export type CalendarSettings = Pick<
  DeviceSettings,
  'calendarEnabled' | 'calendarLogEnabled' | 'calendarLogId' | 'calendarReadIds' | 'calendarShowNext' | 'calendarWarnMinutes'
>;

export interface CalendarView {
  access: CalendarAccess;
  calendars: CalendarInfo[];
  /** Upcoming events (next 24 h) from the chosen calendars; empty when "show next event" is off. */
  events: CalendarEvent[];
  message: string | null;
  /** Focus blocks written to the calendar since the app started. */
  loggedCount: number;
  lastRefreshAt: number | null;
}

export const EMPTY_CALENDAR_VIEW: CalendarView = { access: 'unknown', calendars: [], events: [], message: null, loggedCount: 0, lastRefreshAt: null };

interface Pending {
  uid: string;
  calendarId: string;
  title: string;
  startsAt: number;
  endsAt: number;
  attempts: number;
}

export interface CalendarSyncDeps {
  port: CalendarPort;
  kv: KeyValueStore;
  now: () => number;
  getSettings: () => CalendarSettings;
  onChange: (view: CalendarView) => void;
}

export type EnableResult = { ok: true } | { ok: false; message: string };

export function accessMessage(access: CalendarAccess): string | null {
  switch (access) {
    case 'granted':
      return null;
    case 'notDetermined':
      return 'Calendar access has not been allowed yet.';
    case 'denied':
    case 'restricted':
      return 'Calendar access is off for FocusFlow. Open System Settings → Privacy & Security → Calendars and turn FocusFlow on.';
    case 'writeOnly':
      return 'FocusFlow needs full calendar access to show your next event. In System Settings → Privacy & Security → Calendars choose Full Access.';
    default:
      return 'Calendars are not available on this device.';
  }
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Reads upcoming events and logs finished focus blocks. All calendar calls are queued one after the
 * other, so a refresh and a log never race. A block that could not be written is kept (and saved to
 * disk) and tried again at the next refresh; writing the same block twice makes one event.
 */
export class CalendarSync {
  private view: CalendarView = { ...EMPTY_CALENDAR_VIEW };
  private pending: Pending[] = [];
  private chain: Promise<unknown> = Promise.resolve();
  private inFlight = false;

  constructor(private readonly deps: CalendarSyncDeps) {}

  getView(): CalendarView {
    return this.view;
  }

  /** Restores blocks that were waiting to be written when the app last closed. */
  async load(): Promise<void> {
    const saved = await readJson<Pending[]>(this.deps.kv, PENDING_KEY);
    if (!Array.isArray(saved)) return;
    this.pending = saved
      .filter((p) => p && typeof p.uid === 'string' && typeof p.calendarId === 'string' && typeof p.title === 'string' && Number.isFinite(p.startsAt) && Number.isFinite(p.endsAt))
      .map((p) => ({ uid: p.uid, calendarId: p.calendarId, title: p.title, startsAt: p.startsAt, endsAt: p.endsAt, attempts: Number.isFinite(p.attempts) ? p.attempts : 0 }))
      .slice(-MAX_PENDING);
  }

  refresh(): Promise<void> {
    return this.enqueue(() => this.doRefresh());
  }

  /** Called often (every tick): refreshes only when the last read is old enough. */
  refreshIfStale(): void {
    if (!this.deps.getSettings().calendarEnabled || this.inFlight) return;
    const last = this.view.lastRefreshAt;
    if (last === null || this.deps.now() - last >= REFRESH_EVERY_MS) void this.refresh();
  }

  /** Resolves when every queued calendar call has finished (shutdown and tests). */
  idle(): Promise<void> {
    return this.chain.then(() => undefined);
  }

  /** Asks macOS for permission if needed. Does not change any setting. */
  async enable(): Promise<EnableResult> {
    let access = await this.status();
    if (access === 'notDetermined') {
      try {
        await this.deps.port.requestAccess();
      } catch (e) {
        const message = errorText(e);
        this.set({ ...this.view, message });
        return { ok: false, message };
      }
      access = await this.status();
    }
    if (access === 'granted') return { ok: true };
    const message = accessMessage(access) ?? 'Calendar access was not allowed.';
    this.set({ ...this.view, access, message });
    return { ok: false, message };
  }

  clear(): void {
    this.set({ ...EMPTY_CALENDAR_VIEW, loggedCount: this.view.loggedCount });
  }

  /** A finished focus block: write it to the chosen calendar (if logging is on). */
  logSession(r: SessionRecord): Promise<void> {
    const s = this.deps.getSettings();
    if (!s.calendarEnabled || !s.calendarLogEnabled || s.calendarLogId === '' || !isLoggable(r)) return Promise.resolve();
    if (!(r.endedAt > r.startedAt)) return Promise.resolve();
    return this.enqueue(async () => {
      if (!this.pending.some((p) => p.uid === r.id)) {
        this.pending.push({ uid: r.id, calendarId: s.calendarLogId, title: sessionEventTitle(r), startsAt: r.startedAt, endsAt: r.endedAt, attempts: 0 });
        this.pending = this.pending.slice(-MAX_PENDING);
        await this.savePending();
      }
      const message = await this.flush();
      if (message !== this.view.message) this.set({ ...this.view, message });
    });
  }

  // ---- internals -----------------------------------------------------------

  private enqueue(job: () => Promise<void>): Promise<void> {
    const run = this.chain.then(job, job);
    this.chain = run.catch(() => undefined);
    return run.catch(() => undefined);
  }

  private async status(): Promise<CalendarAccess> {
    try {
      return await this.deps.port.status();
    } catch {
      return 'unavailable';
    }
  }

  private async doRefresh(): Promise<void> {
    this.inFlight = true;
    try {
      const s = this.deps.getSettings();
      if (!s.calendarEnabled) {
        this.clear();
        return;
      }
      const access = await this.status();
      const now = this.deps.now();
      if (access !== 'granted') {
        this.set({ ...this.view, access, calendars: [], events: [], message: accessMessage(access), lastRefreshAt: now });
        return;
      }
      let message: string | null = null;
      let calendars = this.view.calendars;
      let events: CalendarEvent[] = [];
      try {
        calendars = await this.deps.port.calendars();
      } catch (e) {
        message = errorText(e);
      }
      if (s.calendarShowNext) {
        try {
          events = await this.deps.port.upcoming(now, now + LOOKAHEAD_MS, s.calendarReadIds);
        } catch (e) {
          message = errorText(e);
        }
      }
      message = (await this.flush()) ?? message;
      this.set({ ...this.view, access, calendars, events, message, lastRefreshAt: now });
    } finally {
      this.inFlight = false;
    }
  }

  /** Writes waiting blocks, oldest first. Returns a message when something could not be written. */
  private async flush(): Promise<string | null> {
    let message: string | null = null;
    let logged = 0;
    for (const p of [...this.pending]) {
      try {
        await this.deps.port.logSession({ calendarId: p.calendarId, uid: p.uid, title: p.title, startsAt: p.startsAt, endsAt: p.endsAt });
        this.pending = this.pending.filter((x) => x.uid !== p.uid);
        logged += 1;
      } catch (e) {
        p.attempts += 1;
        message = `Could not add a focus block to your calendar: ${errorText(e)}`;
        if (p.attempts >= MAX_ATTEMPTS) this.pending = this.pending.filter((x) => x.uid !== p.uid);
        break;
      }
    }
    if (logged > 0) this.view = { ...this.view, loggedCount: this.view.loggedCount + logged };
    await this.savePending();
    return message;
  }

  private async savePending(): Promise<void> {
    try {
      if (this.pending.length === 0) await this.deps.kv.remove(PENDING_KEY);
      else await writeJson(this.deps.kv, PENDING_KEY, this.pending);
    } catch {
      /* the queue stays in memory; the next save tries again */
    }
  }

  private set(view: CalendarView): void {
    this.view = view;
    this.deps.onChange(view);
  }
}
