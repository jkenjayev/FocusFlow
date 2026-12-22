import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import type { TFunction } from '../i18n';
import { formatClock, formatMinutes } from '../core/format';
import { MAX_GOAL_LENGTH } from '../core/goals';
import { assessBreakHealth, computeDashboard } from '../core/stats';
import { PHASE_CHIP, PHASE_COLOR, timeOfDay } from './phaseStyle';
import { TimerRing } from './components';
import { QuoteCard } from './QuoteCard';
import { TodoPicker } from './TodoPicker';
import { IconAlert, IconFlame, IconLock, IconPause, IconPlay, IconReset, IconSkip } from './Icons';
import { useApp, useController } from './context';
import { useLang, useT } from './useT';

/** Phone ring: as wide as the screen allows with comfortable margins, never larger than 300 px. */
export function mobileRingSize(viewportWidth: number): number {
  return Math.round(Math.max(220, Math.min(300, viewportWidth - 72)));
}

/** A short tick under the thumb. Silently does nothing where vibration is unavailable or refused. */
export function haptic(ms = 12): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms);
  } catch {
    /* no vibration motor or blocked: fine */
  }
}

function useViewportWidth(): number {
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 390 : window.innerWidth));
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

function greeting(t: TFunction, now = new Date()): string {
  const h = now.getHours();
  return h < 5 ? t('shell.focus.greeting.night') : h < 12 ? t('shell.focus.greeting.morning') : h < 18 ? t('shell.focus.greeting.afternoon') : t('shell.focus.greeting.evening');
}

/** A goal field that saves when it loses focus or on Enter (like the desktop goals card). */
function GoalField({ value, placeholder, label, className, onCommit }: { value: string; placeholder: string; label: string; className: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const enter = (e: KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && (e.target as HTMLInputElement).blur();
  return (
    <input
      className={className} aria-label={label} placeholder={placeholder} maxLength={MAX_GOAL_LENGTH} value={draft} enterKeyHint="done"
      onChange={(e) => setDraft(e.target.value)} onBlur={() => draft !== value && onCommit(draft)} onKeyDown={enter}
    />
  );
}

/**
 * The phone's focus screen. One idea per screen: the timer is the hero, the controls sit in the
 * thumb zone, the block's goal is written right under the clock, and everything else (today's
 * numbers, the quote, the cycle goal) stays quiet below. While a block runs the page dims what is
 * not the timer, so the screen itself stops competing for attention.
 */
export function MobileFocusView() {
  const c = useController();
  const t = useT();
  const lang = useLang();
  const width = useViewportWidth();
  const snap = useApp((s) => s.snapshot);
  const settings = useApp((s) => s.settings);
  const records = useApp((s) => s.records);
  const warnings = useApp((s) => s.warnings);
  const profile = useApp((s) => s.profile);

  const stats = useMemo(() => computeDashboard(records, Date.now(), settings.dailyGoalSessions, 7), [records, settings.dailyGoalSessions]);
  const health = assessBreakHealth(stats.today, stats.today.skippedBreaks);

  const ring = mobileRingSize(width);
  const locked = settings.breakMode === 'firm' && snap.kind !== 'focus';
  const running = snap.status === 'running';
  const total = snap.plannedSeconds * 1000;
  const progress = total > 0 ? 1 - snap.remainingMs / total : 0;
  const n = settings.focusSessionsBeforeLongBreak;
  const currentIndex = snap.kind === 'focus' ? snap.focusCountInCycle : -1;
  const phaseName = t(`phase.${snap.kind}`);
  const step =
    snap.kind === 'focus'
      ? t('shell.focus.sessionOf', { current: Math.min(snap.focusCountInCycle + 1, n), total: n })
      : snap.kind === 'longBreak'
        ? t('shell.focus.longBreakEarned')
        : t('shell.focus.quickBreather');
  const status =
    running && snap.endsAt !== null
      ? t('shell.mfocus.endsAt', { time: timeOfDay(snap.endsAt, lang) })
      : snap.status === 'paused'
        ? t('shell.mfocus.paused')
        : t('shell.mfocus.ready');
  const goalDone = Math.min(stats.today.focusSessions, settings.dailyGoalSessions);
  const goalPct = settings.dailyGoalSessions > 0 ? goalDone / settings.dailyGoalSessions : 0;

  const toggle = () => {
    haptic(running ? 8 : 14);
    if (running) c.pause();
    else c.start();
  };

  return (
    <div className="page m-focus" data-kind={snap.kind} data-status={snap.status}>
      <header className="m-top">
        <div className="m-hello">
          <span>{greeting(t)}</span>
          <b>{profile?.title ?? 'FocusFlow'}</b>
        </div>
        <div className="m-goal" role="img" aria-label={t('shell.mfocus.goalProgress', { done: stats.today.focusSessions, count: settings.dailyGoalSessions })}>
          <TimerRing size={44} stroke={4} progress={goalPct} color="var(--focus)" label={t('shell.mfocus.goalProgress', { done: stats.today.focusSessions, count: settings.dailyGoalSessions })}>
            <span className="tnum">{stats.today.focusSessions}</span>
          </TimerRing>
        </div>
      </header>

      {warnings.length > 0 && (
        <div className="banner" role="alert">
          <div style={{ flex: 1 }}>
            <b>{t('shell.focus.warningsTitle')}</b>
            <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          </div>
          <button className="btn sm" onClick={c.dismissWarnings}>{t('shell.focus.dismiss')}</button>
        </div>
      )}

      <section className="m-stage" aria-label={t('shell.focus.timer')}>
        <span className={`chip ${PHASE_CHIP[snap.kind]} m-phase`}><span className="dot" /> {phaseName} · {step}</span>

        <TimerRing size={ring} stroke={Math.max(8, Math.round(ring / 26))} progress={progress} color={PHASE_COLOR[snap.kind]} label={t('shell.focus.timerLabel', { phase: phaseName })}>
          <div className="m-clock tnum" aria-live="off" style={{ fontSize: Math.round(ring * 0.25) }}>{formatClock(snap.remainingMs / 1000)}</div>
          <div className="m-status">{status}</div>
        </TimerRing>

        <div className="cycle" aria-label={t('shell.focus.cycleProgress', { done: snap.focusCountInCycle, count: n })}>
          {Array.from({ length: n }, (_, i) => (
            <i key={i} className={i < snap.focusCountInCycle ? 'done' : i === currentIndex ? 'now' : ''} />
          ))}
          <i className={`long${snap.kind === 'longBreak' ? ' now' : ''}`} />
        </div>

        <GoalField
          className="m-intent"
          label={t('shell.mfocus.intentAria')}
          placeholder={snap.kind === 'focus' ? t('shell.mfocus.intent') : t('shell.mfocus.intentNext')}
          value={snap.blockGoal}
          onCommit={(v) => c.setGoals({ blockGoal: v })}
        />
        <TodoPicker kind="block" />
      </section>

      {locked ? (
        <div className="m-controls locked">
          {!running && <button className="m-play wide" onClick={() => { haptic(14); c.start(); }}><IconPlay /> {t('shell.focus.startBreak')}</button>}
          <div className="lock-note"><IconLock width={16} height={16} /> {t('shell.focus.firmNote')}</div>
        </div>
      ) : (
        <div className="m-controls">
          <button className="m-side" aria-label={t('common.reset')} onClick={() => { haptic(8); c.reset(); }}><IconReset /></button>
          <button className="m-play" aria-label={running ? t('common.pause') : snap.status === 'paused' ? t('common.resume') : t('common.start')} onClick={toggle}>
            {running ? <IconPause width={30} height={30} /> : <IconPlay width={30} height={30} />}
          </button>
          <button className="m-side" aria-label={snap.kind === 'focus' ? t('shell.focus.abandon') : t('shell.focus.skipBreak')} onClick={() => { haptic(8); c.skip(); }}><IconSkip /></button>
        </div>
      )}

      {stats.today.skippedBreaks > 0 && (
        <div className={`health m-health ${health.level === 'alert' ? 'alert' : ''}`} role="status">
          <div className="badge"><IconAlert /></div>
          <div>
            <b>{t('shell.focus.skippedToday', { count: stats.today.skippedBreaks })}</b>
            <p>{health.message}</p>
          </div>
          {settings.breakMode === 'flexible' && <button className="btn sm" onClick={() => void c.updateSettings({ breakMode: 'firm' })}>{t('shell.focus.switchFirm')}</button>}
        </div>
      )}

      <section className="m-stats card" aria-label={t('shell.focus.statFocusTime')}>
        <div><b className="tnum">{formatMinutes(stats.today.focusMinutes)}</b><span>{t('shell.mfocus.statFocus')}</span></div>
        <div><b className="tnum">{stats.today.focusSessions}<small> / {settings.dailyGoalSessions}</small></b><span>{t('shell.mfocus.statSessions')}</span></div>
        <div><b className="tnum"><IconFlame width={16} height={16} style={{ color: 'var(--warn)' }} />{stats.streakDays}</b><span>{t('shell.mfocus.statStreak')}</span></div>
      </section>

      <div className="m-quiet">
        <QuoteCard />
        <div className="card goal-field">
          <label className="m-cycle">
            <span>{t('shell.mfocus.cycleGoal')}</span>
            <GoalField className="input" label={t('shell.mfocus.cycleGoal')} placeholder={t('shell.goals.cyclePlaceholder')} value={snap.cycleGoal} onCommit={(v) => c.setGoals({ cycleGoal: v })} />
          </label>
          <TodoPicker kind="cycle" />
        </div>
      </div>
    </div>
  );
}
