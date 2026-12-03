import type { EngineSnapshot } from './engine';
import { deviceLocales, resolveLanguage, type Lang } from '../i18n';
import { computeDashboard } from './stats';
import type { PhaseKind, SessionRecord, Settings, ThemeId } from './types';

/** Everything the island window needs; it counts down on its own from `endsAt`. */
export interface IslandState {
  kind: PhaseKind;
  status: 'idle' | 'running' | 'paused';
  endsAt: number | null;
  remainingMs: number;
  plannedSeconds: number;
  theme: ThemeId;
  /** Firm break mode: no skip button, no pause. */
  locked: boolean;
  sessionsToday: number;
  goal: number;
  skippedToday: number;
  cycleDone: number;
  cycleLength: number;
  /** Extra summary for the menu-bar popover. */
  focusMinutesToday: number;
  breaksTakenToday: number;
  streakDays: number;
  cycleGoal: string;
  blockGoal: string;
  /** Quote shown after the last break (id into the bundled library) and whether it is liked. */
  quoteId: string | null;
  quoteLiked: boolean;
  /** The next calendar event (Mac Calendar), or null: off, none, or nothing left today. */
  nextEvent: { title: string; startsAt: number; endsAt: number } | null;
  calendarWarnMinutes: number;
  /** The last seven days, for the Dashboard widget: focus minutes per day (oldest first, today last) and the week's totals. */
  week: { days: number[]; minutes: number; sessions: number; skipped: number; completion: number };
  /** Language of the text the popover and island show (they are separate windows). */
  lang: Lang;
  /** Focus music that is loaded (playing, paused or loading), or null. */
  music: { state: 'loading' | 'playing' | 'paused'; title: string; position?: number | null; duration?: number | null; silent?: boolean; ad?: boolean } | null;
}

export function buildIslandState(
  snap: EngineSnapshot,
  settings: Settings,
  records: readonly SessionRecord[],
  now: number,
  quote: { id: string | null; liked: boolean } = { id: null, liked: false },
  nextEvent: IslandState['nextEvent'] = null,
  music: IslandState['music'] = null,
): IslandState {
  const dash = computeDashboard(records, now, settings.dailyGoalSessions, 7);
  const today = dash.today;
  const weekFocusStarted = dash.week.focusSessions + dash.week.interruptedFocus;
  return {
    kind: snap.kind,
    status: snap.status,
    endsAt: snap.endsAt,
    // A running timer is described by endsAt only, so the key is stable between ticks.
    remainingMs: snap.status === 'running' ? 0 : snap.remainingMs,
    plannedSeconds: snap.plannedSeconds,
    theme: settings.theme,
    locked: settings.breakMode === 'firm' && snap.kind !== 'focus',
    sessionsToday: today.focusSessions,
    goal: settings.dailyGoalSessions,
    skippedToday: today.skippedBreaks,
    cycleDone: snap.focusCountInCycle,
    cycleLength: settings.focusSessionsBeforeLongBreak,
    focusMinutesToday: today.focusMinutes,
    breaksTakenToday: today.shortBreaks + today.longBreaks,
    streakDays: dash.streakDays,
    cycleGoal: snap.cycleGoal,
    blockGoal: snap.blockGoal,
    quoteId: quote.id,
    quoteLiked: quote.liked,
    nextEvent,
    calendarWarnMinutes: settings.calendarWarnMinutes,
    music,
    week: {
      days: dash.daily.map((d) => Math.round(d.focusMinutes)),
      minutes: Math.round(dash.week.focusMinutes),
      sessions: dash.week.focusSessions,
      skipped: dash.week.skippedBreaks,
      // Completed focus blocks out of all focus blocks that were started this week (0..100).
      completion: weekFocusStarted > 0 ? Math.round((100 * dash.week.focusSessions) / weekFocusStarted) : 0,
    },
    lang: resolveLanguage(settings.language, deviceLocales()),
  };
}
