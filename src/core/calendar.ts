import { getActiveLanguage, translate, type Lang } from '../i18n';
import type { SessionRecord } from './types';

/** What the Mac says about calendar permission ('unavailable' = not a Mac, or no calendar store). */
export type CalendarAccess = 'unknown' | 'notDetermined' | 'granted' | 'denied' | 'restricted' | 'writeOnly' | 'unavailable';

export interface CalendarInfo {
  id: string;
  title: string;
  /** The account it belongs to: iCloud, Google, Exchange... */
  account: string;
  writable: boolean;
}

export interface CalendarEvent {
  id: string;
  title: string;
  startsAt: number;
  endsAt: number;
  allDay: boolean;
  calendarId: string;
  calendarTitle: string;
}

/** Focus blocks shorter than this are not worth a calendar entry. */
export const MIN_LOGGED_SECONDS = 60;

/** Only the user's own, finished focus time is logged. Breaks never are. */
export function isLoggable(r: SessionRecord): boolean {
  return r.kind === 'focus' && !r.deleted && r.actualSeconds >= MIN_LOGGED_SECONDS;
}

export function sessionEventTitle(r: Pick<SessionRecord, 'blockGoal' | 'completed'>): string {
  const base = r.blockGoal ? `Focus: ${r.blockGoal}` : 'Focus';
  return r.completed ? base : `${base} (stopped early)`;
}

export type EventLike = Pick<CalendarEvent, 'title' | 'startsAt' | 'endsAt' | 'allDay'>;

/**
 * The next timed event that has not ended yet (one that is on right now counts). All-day events are
 * ignored: a birthday or a holiday is not a meeting that interrupts focus.
 */
export function nextEvent<T extends EventLike>(events: readonly T[], now: number): T | null {
  let best: T | null = null;
  for (const e of events) {
    if (e.allDay || e.endsAt <= now) continue;
    if (best === null || e.startsAt < best.startsAt) best = e;
  }
  return best;
}

export interface UpcomingNote {
  title: string;
  startsAt: number;
  endsAt: number;
  /** It has already started. */
  ongoing: boolean;
  /** Whole minutes until it starts (rounded up); 0 when ongoing. */
  minutes: number;
  /** The focus block in progress, or about to start, would still be running when it starts. */
  conflict: boolean;
  /** It starts within the warning window. */
  soon: boolean;
}

/**
 * What the popover says about the calendar. `focusEndsAt` is when the current/next focus block would
 * end (null during a break). Pure: the caller passes the clock.
 */
export function upcomingNote(
  events: readonly EventLike[],
  now: number,
  opts: { focusEndsAt: number | null; warnMinutes: number },
): UpcomingNote | null {
  const e = nextEvent(events, now);
  if (!e) return null;
  const ongoing = e.startsAt <= now;
  const minutes = ongoing ? 0 : Math.ceil((e.startsAt - now) / 60_000);
  return {
    title: e.title,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    ongoing,
    minutes,
    conflict: !ongoing && opts.focusEndsAt !== null && e.startsAt < opts.focusEndsAt,
    soon: ongoing || (opts.warnMinutes > 0 && minutes <= opts.warnMinutes),
  };
}

/** "in 12 min", "in 1 h 5 min", "now" (translated; the language defaults to the app's active one). */
export function untilLabel(minutes: number, ongoing: boolean, lang: Lang = getActiveLanguage()): string {
  if (ongoing || minutes <= 0) return translate(lang, 'windows.until.now');
  if (minutes < 60) return translate(lang, 'windows.until.minutes', { n: minutes });
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? translate(lang, 'windows.until.hours', { h }) : translate(lang, 'windows.until.hoursMinutes', { h, m });
}
