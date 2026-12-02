import { useEffect, useState } from 'react';
import { formatClock } from '../core/format';
import type { IslandState } from '../core/island';
import { isLang, translate, type Lang } from '../i18n';
import { Equalizer, musicLabel, soundIsPlaying } from './Equalizer';
import { MusicProgress } from './MusicProgress';
import { IconPause, IconPlay, IconGear } from './Icons';

export interface IslandViewProps {
  state: IslandState;
  now: number;
  shape: 'notch' | 'float';
  expanded: boolean;
  onAction: (id: 'toggle' | 'skip' | 'break' | 'music' | 'settings') => void;
  /** Jump to this many seconds in the background video (the progress bar is then clickable). */
  onSeek?: (seconds: number) => void;
}

/** How long the panel stays mounted after closing (its fade-out plus a little), in ms. */
export const PANEL_LEAVE_MS = 320;

const COLOR = { focus: 'var(--focus)', shortBreak: 'var(--short)', longBreak: 'var(--long)' } as const;

export function islandSeconds(s: IslandState, now: number): number {
  return s.status === 'running' && s.endsAt !== null ? Math.max(0, (s.endsAt - now) / 1000) : s.remainingMs / 1000;
}

/** The pill around the notch: phase on the left wing, countdown on the right, controls on hover. */
export function IslandView({ state, now, shape, expanded, onAction, onSeek }: IslandViewProps) {
  const seconds = islandSeconds(state, now);
  const progress = state.plannedSeconds > 0 ? 1 - seconds / state.plannedSeconds : 0;
  const running = state.status === 'running';
  const lang: Lang = isLang(state.lang) ? state.lang : 'en';
  const tr = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);
  const label = tr(`phase.${state.kind}`);
  const music = state.music;
  const playing = music ? soundIsPlaying(music) : false;
  // The panel fades in a moment after the shape starts growing and stays mounted until it has faded out
  // after the shape shrinks, so opening and closing are one smooth movement, not a cut.
  const [mounted, setMounted] = useState(expanded);
  const [open, setOpen] = useState(expanded);
  useEffect(() => {
    if (expanded) {
      setMounted(true);
      const f = requestAnimationFrame(() => setOpen(true));
      return () => cancelAnimationFrame(f);
    }
    setOpen(false);
    const t = setTimeout(() => setMounted(false), PANEL_LEAVE_MS);
    return () => clearTimeout(t);
  }, [expanded]);

  return (
    <div className="island" data-shape={shape} data-expanded={expanded} data-music={state.music ? "true" : undefined} data-status={state.status} style={{ ['--c' as string]: COLOR[state.kind] }}>
      <div className="bar">
        <div className="left">{playing ? <Equalizer active bars={3} /> : <span className="pulse" />} {label}</div>
        <div aria-hidden="true" />
        <div className="right" aria-label={tr('windows.timeLeft', { phase: label })}><span className="clock">{formatClock(seconds)}</span>{state.status === 'paused' && <IconPause className="paused-mark" width={11} height={11} aria-hidden="true" data-testid="paused-mark" />}</div>
      </div>
      {mounted && (
        <div className={`panel${open ? ' open' : ''}`} aria-hidden={open ? undefined : true}>
          <div className="top">
            <span className="label">{label}{state.kind === 'focus' ? ` · ${Math.min(state.cycleDone + 1, state.cycleLength)}/${state.cycleLength}` : ''}</span>
            <span className="time">{formatClock(seconds)}</span>
          </div>
          {(state.blockGoal || state.cycleGoal) && <div className="island-goal">{state.blockGoal || state.cycleGoal}</div>}
          <div className="track" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }} /></div>
          {music && (
            <div className="music-row" data-state={music.state} data-silent={music.silent ? 'true' : undefined}>
              <Equalizer active={playing} />
              <span className="mtext">
                <small>{musicLabel(music.state, lang, music.silent)}</small>
                <b title={music.title || undefined}>{music.title || 'YouTube'}</b>
              </span>
              <button className="mbtn" aria-label={tr(music.state === 'paused' ? 'windows.music.resume' : 'windows.music.pause')} onClick={() => onAction('music')}>
                {music.state === 'paused' ? <IconPlay width={15} height={15} /> : <IconPause width={15} height={15} />}
              </button>
              <MusicProgress position={music.position} duration={music.duration} lang={lang} onSeek={onSeek} />
            </div>
          )}
          <div className="acts">
            {state.locked ? (
              <span className="locked">{tr('windows.firmNote')}</span>
            ) : (
              <>
                <button className="main" onClick={() => onAction('toggle')}>{tr(running ? 'common.pause' : state.status === 'paused' ? 'common.resume' : 'common.start')}</button>
                {state.kind === 'focus' && state.status !== 'idle' && <button onClick={() => onAction('break')}>{tr('windows.startBreak')}</button>}
                <button onClick={() => onAction('skip')}>{tr(state.kind === 'focus' ? 'windows.island.abandon' : 'windows.skipBreak')}</button>
                <button className="gear" aria-label={tr('windows.pop.settings')} title={tr('windows.pop.settings')} onClick={() => onAction('settings')}><IconGear width={16} height={16} /></button>
              </>
            )}
            <div className="facts">
              <span>{tr('windows.island.today', { done: state.sessionsToday, goal: state.goal })}</span>
              {state.skippedToday > 0 && <span className="warn">{tr('windows.island.breaksSkipped', { count: state.skippedToday })}</span>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
