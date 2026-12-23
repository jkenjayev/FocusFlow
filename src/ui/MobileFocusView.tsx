import { useMemo, useState } from 'react';
import { formatClock } from '../core/format';
import { assessBreakHealth, computeDashboard } from '../core/stats';
import { tankLevel, tankMarks } from '../core/tank';
import { isImmersive } from '../state/appStore';
import { IconAlert, IconLock, IconPause, IconPlay, IconReset, IconSkip, IconTabs, IconVolume } from './Icons';
import { tipFor } from './OverlayView';
import { QuoteCard } from './QuoteCard';
import { TodoPicker } from './TodoPicker';
import { useApp, useController } from './context';
import { AmbienceRows } from './phone/AmbienceRows';
import { BlockSummary } from './phone/BlockSummary';
import { Breathing } from './phone/Breathing';
import { GoalField } from './phone/GoalField';
import { Pips } from './phone/Pips';
import { Sheet } from './phone/Sheet';
import { Tank } from './phone/Tank';
import { haptic } from './phone/haptic';
import { timeOfDay } from './phaseStyle';
import { useLang, useT } from './useT';

/**
 * The phone's Focus screen: one screen of colour that drains while you focus and fills up again during a
 * break. While a phase runs nothing else is on the screen; everything quieter waits below.
 */
export function MobileFocusView() {
  const c = useController();
  const t = useT();
  const lang = useLang();
  const snap = useApp((s) => s.snapshot);
  const settings = useApp((s) => s.settings);
  const features = useApp((s) => s.features);
  const records = useApp((s) => s.records);
  const warnings = useApp((s) => s.warnings);
  const finished = useApp((s) => s.finished);
  const immersive = useApp(isImmersive);
  const [soundOpen, setSoundOpen] = useState(false);

  const today = useMemo(() => computeDashboard(records, Date.now(), settings.dailyGoalSessions, 1).today, [records, settings.dailyGoalSessions]);
  const focus = snap.kind === 'focus';
  const running = snap.status === 'running';
  const paused = snap.status === 'paused';
  const locked = settings.breakMode === 'firm' && !focus;
  const blocks = settings.focusSessionsBeforeLongBreak;
  const clock = formatClock(snap.remainingMs / 1000);
  const [minutes = '', seconds = ''] = clock.split(':');
  const phase = t(`phase.${snap.kind}`);
  const marks = useMemo(() => (focus ? tankMarks(snap.plannedSeconds) : []), [focus, snap.plannedSeconds]);
  const layDown = features.faceDown && settings.faceDownFocus && focus && !running;

  const toggle = () => {
    haptic(running ? 8 : 14);
    if (running) c.pause();
    else c.start();
  };

  return (
    <div className="m-focus" data-kind={snap.kind} data-status={snap.status} data-immersive={immersive || undefined}>
      <section className="m-screen" aria-label={t('shell.focus.timer')}>
        <Tank
          level={tankLevel(snap)}
          minutes={minutes}
          seconds={seconds}
          label={`${phase}, ${clock}`}
          top={focus ? t('phone.block', { current: Math.min(snap.focusCountInCycle + 1, blocks), total: blocks }) : phase}
          goal={focus && running ? snap.blockGoal : ''}
          note={running && snap.endsAt !== null ? t('shell.mfocus.endsAt', { time: timeOfDay(snap.endsAt, lang) }) : paused ? t('shell.mfocus.paused') : t('shell.mfocus.ready')}
          marks={marks}
          flowKey={`${snap.kind}|${snap.status === 'idle'}`}
          live={running}
        />

        <div className="m-ui">
          <div className="m-top">
            {immersive ? (
              <button className="m-round" aria-label={t('phone.showTabs')} onClick={c.showMenu}><IconTabs /></button>
            ) : (
              <button className="m-day" aria-label={t('shell.mfocus.goalProgress', { done: today.focusSessions, count: settings.dailyGoalSessions })} onClick={() => c.setTab('dashboard')}>
                <Pips done={today.focusSessions} total={settings.dailyGoalSessions} />
              </button>
            )}
          </div>

          <div className="m-middle">
            {warnings.length > 0 && (
              <div className="banner" role="alert">
                <div style={{ flex: 1 }}>
                  <b>{t('shell.focus.warningsTitle')}</b>
                  <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                </div>
                <button className="btn sm" onClick={c.dismissWarnings}>{t('shell.focus.dismiss')}</button>
              </div>
            )}
            {!running && (
              <div className="m-ask">
                <GoalField
                  className="m-intent"
                  label={t('shell.mfocus.intentAria')}
                  placeholder={focus ? t('shell.mfocus.intent') : t('shell.mfocus.intentNext')}
                  value={snap.blockGoal}
                  onCommit={(v) => c.setGoals({ blockGoal: v })}
                />
                <TodoPicker kind="block" />
              </div>
            )}
            {running && !focus && settings.breakOverlayEnabled && !finished && (
              <>
                <Breathing />
                <p className="m-tip">{tipFor(snap.endsAt ?? 0, lang)}</p>
              </>
            )}
          </div>

          <div className="m-controls">
            <div className="m-row">
              {!(locked && running) && (
                <button className="m-go" onClick={toggle}>
                  {running ? <IconPause width={22} height={22} /> : <IconPlay width={22} height={22} />}
                  {running ? t('common.pause') : paused ? t('common.resume') : focus ? t('common.start') : t('shell.focus.startBreak')}
                </button>
              )}
              {features.ambience && focus && !paused && (
                <button className="m-round" aria-label={t('phone.sound.title')} data-on={settings.ambience !== 'off' || undefined} onClick={() => setSoundOpen(true)}><IconVolume /></button>
              )}
              {!locked && !running && (paused || snap.focusCountInCycle > 0 || !focus) && (
                <button className="m-round" aria-label={t('common.reset')} onClick={() => { haptic(8); c.reset(); }}><IconReset /></button>
              )}
              {!locked && (snap.status !== 'idle' || !focus) && (
                <button className="m-round" aria-label={focus ? t('shell.focus.abandon') : t('shell.focus.skipBreak')} onClick={() => { haptic(8); c.skip(); }}><IconSkip /></button>
              )}
            </div>
            {locked && <p className="m-hint"><IconLock width={16} height={16} /> {t('shell.focus.firmNote')}</p>}
            {layDown && <p className="m-hint">{paused ? t('phone.layDownPaused') : t('phone.layDown')}</p>}
          </div>
        </div>
      </section>

      {!running && <Below skippedToday={today.skippedBreaks} />}
      {finished && !(focus && running) && <BlockSummary block={finished} />}
      {soundOpen && <Sheet title={t('phone.sound.title')} onClose={() => setSoundOpen(false)}><AmbienceRows /></Sheet>}
    </div>
  );
}

/** Under the timer, while nothing runs: the quote, the goal of the whole cycle, and a word on skipped breaks. */
function Below({ skippedToday }: { skippedToday: number }) {
  const c = useController();
  const t = useT();
  const cycleGoal = useApp((s) => s.snapshot.cycleGoal);
  const breakMode = useApp((s) => s.settings.breakMode);
  const records = useApp((s) => s.records);
  const health = useMemo(() => {
    const { today } = computeDashboard(records, Date.now(), 1, 1);
    return assessBreakHealth(today, today.skippedBreaks, t);
  }, [records, t]);
  return (
    <div className="m-below">
      {skippedToday > 0 && (
        <div className={`health ${health.level === 'alert' ? 'alert' : ''}`} role="status">
          <div className="badge"><IconAlert /></div>
          <div>
            <b>{t('shell.focus.skippedToday', { count: skippedToday })}</b>
            <p>{health.message}</p>
          </div>
          {breakMode === 'flexible' && <button className="btn sm" onClick={() => void c.updateSettings({ breakMode: 'firm' })}>{t('shell.focus.switchFirm')}</button>}
        </div>
      )}
      <QuoteCard />
      <div className="card goal-field">
        <label className="m-cycle">
          <span>{t('shell.mfocus.cycleGoal')}</span>
          <GoalField className="input" label={t('shell.mfocus.cycleGoal')} placeholder={t('shell.goals.cyclePlaceholder')} value={cycleGoal} onCommit={(v) => c.setGoals({ cycleGoal: v })} />
        </label>
        <TodoPicker kind="cycle" />
      </div>
    </div>
  );
}
