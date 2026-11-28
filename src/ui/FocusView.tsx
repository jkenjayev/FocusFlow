import { useEffect, useMemo, useState } from 'react';
import { formatClock, formatMinutes } from '../core/format';
import { assessBreakHealth, computeDashboard } from '../core/stats';
import { PHASE_LABEL } from '../core/types';
import { PHASE_CHIP, PHASE_COLOR } from './phaseStyle';
import { TimerRing } from './components';
import { GoalsCard } from './GoalsCard';
import { QuoteCard } from './QuoteCard';
import { IconAlert, IconFlame, IconLock, IconPause, IconPlay, IconReset, IconSkip } from './Icons';
import { useApp, useController } from './context';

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
      ? `Session ${Math.min(snap.focusCountInCycle + 1, n)} of ${n}`
      : snap.kind === 'longBreak'
        ? 'You earned a long break'
        : 'Quick breather';

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{greeting()}{profile ? `, ${profile.title}` : ''}</h1>
          <p className="sub">
            {stats.today.focusSessions === 0
              ? 'Ready when you are. One focused block at a time.'
              : `${stats.today.focusSessions} of ${settings.dailyGoalSessions} sessions today · ${formatMinutes(stats.today.focusMinutes)} of deep work`}
          </p>
        </div>
        <span className={`chip ${PHASE_CHIP[snap.kind]}`}><span className="dot" /> {PHASE_LABEL[snap.kind]}</span>
      </div>

      {warnings.length > 0 && (
        <div className="banner" role="alert">
          <div style={{ flex: 1 }}>
            <b>Some focus controls could not be applied</b>
            <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          </div>
          <button className="btn sm" onClick={c.dismissWarnings}>Dismiss</button>
        </div>
      )}

      {stats.today.skippedBreaks > 0 && (
        <div className={`health ${todayHealth.level === 'alert' ? 'alert' : ''}`} role="status">
          <div className="badge"><IconAlert /></div>
          <div>
            <b>Today: {stats.today.skippedBreaks} break{stats.today.skippedBreaks === 1 ? '' : 's'} skipped</b>
            <p>{todayHealth.message}</p>
          </div>
          {settings.breakMode === 'flexible' && <button className="btn sm" onClick={() => void c.updateSettings({ breakMode: 'firm' })}>Switch to Firm mode</button>}
        </div>
      )}

      <QuoteCard />

      <GoalsCard />

      <section className="card hero" data-kind={snap.kind} aria-label="Timer">
        <TimerRing size={ring} stroke={Math.round(ring / 23)} progress={progress} color={PHASE_COLOR[snap.kind]} label={`${PHASE_LABEL[snap.kind]} timer`}>
          <div className="clock tnum" aria-live="off" style={{ fontSize: Math.round(ring * 0.237) }}>{formatClock(seconds)}</div>
          <div className="muted">{subtitle}</div>
        </TimerRing>

        <div className="cycle" aria-label={`Cycle progress: ${snap.focusCountInCycle} of ${n} focus sessions done`}>
          {Array.from({ length: n }, (_, i) => (
            <i key={i} className={i < snap.focusCountInCycle ? 'done' : i === currentIndex ? 'now' : ''} />
          ))}
          <i className={`long${snap.kind === 'longBreak' ? ' now' : ''}`} title={`Long break (${settings.longBreakMinutes} min)`} />
        </div>

        {locked ? (
          <div className="controls" style={{ flexDirection: 'column' }}>
            {snap.status !== 'running' && <button className="btn primary" onClick={c.start}><IconPlay /> Start break</button>}
            <div className="lock-note"><IconLock width={16} height={16} /> Firm break: step away until it ends. It cannot be skipped.</div>
          </div>
        ) : (
          <div className="controls">
            <button className="btn icon" aria-label="Reset" title="Reset" onClick={c.reset}><IconReset /></button>
            <button className="btn primary" onClick={running ? c.pause : c.start}>
              {running ? <><IconPause /> Pause</> : <><IconPlay /> {snap.status === 'paused' ? 'Resume' : 'Start'}</>}
            </button>
            <button className="btn icon" aria-label="Skip" title={snap.kind === 'focus' ? 'Abandon this session' : 'Skip break (counted as skipped)'} onClick={c.skip}><IconSkip /></button>
          </div>
        )}
      </section>

      <div className="grid cols-3">
        <div className="card stat-chip"><b className="tnum">{formatMinutes(stats.today.focusMinutes)}</b><span>Focus time today</span></div>
        <div className="card stat-chip"><b className="tnum">{stats.today.focusSessions}<small className="muted"> / {settings.dailyGoalSessions}</small></b><span>Sessions · daily goal</span></div>
        <div className="card stat-chip"><b className="tnum row" style={{ gap: 6 }}><IconFlame style={{ color: 'var(--warn)' }} />{stats.streakDays}<small className="muted"> day{stats.streakDays === 1 ? '' : 's'}</small></b><span>Current streak</span></div>
      </div>
    </div>
  );
}

function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
