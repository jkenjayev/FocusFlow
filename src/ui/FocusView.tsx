import { useEffect, useMemo, useState } from 'react';
import type { TFunction } from '../i18n';
import { formatClock, formatMinutes } from '../core/format';
import { assessBreakHealth, computeDashboard } from '../core/stats';
import { PHASE_CHIP, PHASE_COLOR } from './phaseStyle';
import { TimerRing } from './components';
import { GoalsCard } from './GoalsCard';
import { QuoteCard } from './QuoteCard';
import { IconAlert, IconFlame, IconLock, IconPause, IconPlay, IconReset, IconSkip } from './Icons';
import { useApp, useController } from './context';
import { useT } from './useT';

/** The ring shrinks on phones so it never overflows the screen. */
export function ringSizeFor(viewportWidth: number): number {
  // Phones: a compact ring so the Start button is visible without scrolling.
  if (viewportWidth < 600) return Math.max(200, Math.min(250, viewportWidth - 110));
  return Math.min(320, viewportWidth - 72);
}

function useRingSize(): number {
  const [size, setSize] = useState(() => ringSizeFor(typeof window === 'undefined' ? 1024 : window.innerWidth));
  useEffect(() => {
    const on = () => setSize(ringSizeFor(window.innerWidth));
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

export function FocusView() {
  const ring = useRingSize();
  const c = useController();
  const t = useT();
  const snap = useApp((s) => s.snapshot);
  const settings = useApp((s) => s.settings);
  const records = useApp((s) => s.records);
  const warnings = useApp((s) => s.warnings);
  const profile = useApp((s) => s.profile);

  const stats = useMemo(() => computeDashboard(records, Date.now(), settings.dailyGoalSessions, 7), [records, settings.dailyGoalSessions]);

  const todayHealth = assessBreakHealth(stats.today, stats.today.skippedBreaks);
  const locked = settings.breakMode === 'firm' && snap.kind !== 'focus';

  const total = snap.plannedSeconds * 1000;
  const progress = total > 0 ? 1 - snap.remainingMs / total : 0;
  const seconds = snap.remainingMs / 1000;
  const running = snap.status === 'running';
  const n = settings.focusSessionsBeforeLongBreak;
  const currentIndex = snap.kind === 'focus' ? snap.focusCountInCycle : -1;

  const subtitle =
    snap.kind === 'focus'
      ? t('shell.focus.sessionOf', { current: Math.min(snap.focusCountInCycle + 1, n), total: n })
      : snap.kind === 'longBreak'
        ? t('shell.focus.longBreakEarned')
        : t('shell.focus.quickBreather');
  const phaseName = t(`phase.${snap.kind}`);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{greeting(t)}{profile ? `, ${profile.title}` : ''}</h1>
          <p className="sub">
            {stats.today.focusSessions === 0
              ? t('shell.focus.ready')
              : t('shell.focus.todaySummary', { done: stats.today.focusSessions, count: settings.dailyGoalSessions, time: formatMinutes(stats.today.focusMinutes) })}
          </p>
        </div>
        <span className={`chip ${PHASE_CHIP[snap.kind]}`}><span className="dot" /> {phaseName}</span>
      </div>

      {warnings.length > 0 && (
        <div className="banner" role="alert">
          <div style={{ flex: 1 }}>
            <b>{t('shell.focus.warningsTitle')}</b>
            <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          </div>
          <button className="btn sm" onClick={c.dismissWarnings}>{t('shell.focus.dismiss')}</button>
        </div>
      )}

      {stats.today.skippedBreaks > 0 && (
        <div className={`health ${todayHealth.level === 'alert' ? 'alert' : ''}`} role="status">
          <div className="badge"><IconAlert /></div>
          <div>
            <b>{t('shell.focus.skippedToday', { count: stats.today.skippedBreaks })}</b>
            <p>{todayHealth.message}</p>
          </div>
          {settings.breakMode === 'flexible' && <button className="btn sm" onClick={() => void c.updateSettings({ breakMode: 'firm' })}>{t('shell.focus.switchFirm')}</button>}
        </div>
      )}

      <QuoteCard />

      <GoalsCard />

      <section className="card hero" data-kind={snap.kind} aria-label={t('shell.focus.timer')}>
        <TimerRing size={ring} stroke={Math.round(ring / 23)} progress={progress} color={PHASE_COLOR[snap.kind]} label={t('shell.focus.timerLabel', { phase: phaseName })}>
          <div className="clock tnum" aria-live="off" style={{ fontSize: Math.round(ring * 0.237) }}>{formatClock(seconds)}</div>
          <div className="muted">{subtitle}</div>
        </TimerRing>

        <div className="cycle" aria-label={t('shell.focus.cycleProgress', { done: snap.focusCountInCycle, count: n })}>
          {Array.from({ length: n }, (_, i) => (
            <i key={i} className={i < snap.focusCountInCycle ? 'done' : i === currentIndex ? 'now' : ''} />
          ))}
          <i className={`long${snap.kind === 'longBreak' ? ' now' : ''}`} title={`${t('phase.longBreak')} (${t('common.minutesShort', { n: settings.longBreakMinutes })})`} />
        </div>

        {locked ? (
          <div className="controls" style={{ flexDirection: 'column' }}>
            {snap.status !== 'running' && <button className="btn primary" onClick={c.start}><IconPlay /> {t('shell.focus.startBreak')}</button>}
            <div className="lock-note"><IconLock width={16} height={16} /> {t('shell.focus.firmNote')}</div>
          </div>
        ) : (
          <div className="controls">
            <button className="btn icon" aria-label={t('common.reset')} title={t('common.reset')} onClick={c.reset}><IconReset /></button>
            <button className="btn primary" onClick={running ? c.pause : c.start}>
              {running ? <><IconPause /> {t('common.pause')}</> : <><IconPlay /> {snap.status === 'paused' ? t('common.resume') : t('common.start')}</>}
            </button>
            <button className="btn icon" aria-label={t('common.skip')} title={snap.kind === 'focus' ? t('shell.focus.abandon') : t('shell.focus.skipBreak')} onClick={c.skip}><IconSkip /></button>
          </div>
        )}
      </section>

      <div className="grid cols-3">
        <div className="card stat-chip"><b className="tnum">{formatMinutes(stats.today.focusMinutes)}</b><span>{t('shell.focus.statFocusTime')}</span></div>
        <div className="card stat-chip"><b className="tnum">{stats.today.focusSessions}<small className="muted"> / {settings.dailyGoalSessions}</small></b><span>{t('shell.focus.statSessions')}</span></div>
        <div className="card stat-chip"><b className="tnum row" style={{ gap: 6 }}><IconFlame style={{ color: 'var(--warn)' }} />{stats.streakDays}<small className="muted"> {t('shell.focus.streakUnit', { count: stats.streakDays })}</small></b><span>{t('shell.focus.statStreak')}</span></div>
      </div>
    </div>
  );
}

function greeting(t: TFunction, now = new Date()): string {
  const h = now.getHours();
  return h < 5 ? t('shell.focus.greeting.night') : h < 12 ? t('shell.focus.greeting.morning') : h < 18 ? t('shell.focus.greeting.afternoon') : t('shell.focus.greeting.evening');
}
