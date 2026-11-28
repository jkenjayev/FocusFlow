import { formatClock } from '../core/format';
import type { IslandState } from '../core/island';
import { PHASE_LABEL } from '../core/types';
import { Equalizer, musicLabel } from './Equalizer';
import { IconPause, IconPlay } from './Icons';

export interface IslandViewProps {
  state: IslandState;
  now: number;
  shape: 'notch' | 'float';
  expanded: boolean;
  onAction: (id: 'toggle' | 'skip' | 'music') => void;
}

const COLOR = { focus: 'var(--focus)', shortBreak: 'var(--short)', longBreak: 'var(--long)' } as const;

export function islandSeconds(s: IslandState, now: number): number {
  return s.status === 'running' && s.endsAt !== null ? Math.max(0, (s.endsAt - now) / 1000) : s.remainingMs / 1000;
}

/** The pill around the notch: phase on the left wing, countdown on the right, controls on hover. */
export function IslandView({ state, now, shape, expanded, onAction }: IslandViewProps) {
  const seconds = islandSeconds(state, now);
  const progress = state.plannedSeconds > 0 ? 1 - seconds / state.plannedSeconds : 0;
  const running = state.status === 'running';
  const label = PHASE_LABEL[state.kind];
  const music = state.music;
  const playing = music?.state === 'playing';

  return (
    <div className="island" data-shape={shape} data-expanded={expanded} data-status={state.status} style={{ ['--c' as string]: COLOR[state.kind] }}>
      <div className="bar">
        <div className="left">{playing ? <Equalizer active bars={3} /> : <span className="pulse" />} {label}</div>
        <div aria-hidden="true" />
        <div className="right" aria-label={`${label} time left`}>{formatClock(seconds)}{state.status === 'paused' ? ' ⏸' : ''}</div>
      </div>
      {expanded && (
        <div className="panel">
          <div className="top">
            <span className="label">{label}{state.kind === 'focus' ? ` · ${Math.min(state.cycleDone + 1, state.cycleLength)}/${state.cycleLength}` : ''}</span>
            <span className="time">{formatClock(seconds)}</span>
          </div>
          {(state.blockGoal || state.cycleGoal) && <div className="island-goal">{state.blockGoal || state.cycleGoal}</div>}
          <div className="track" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }} /></div>
          {music && (
            <div className="music-row" data-state={music.state}>
              <Equalizer active={playing} />
              <span className="mtext">
                <small>{musicLabel(music.state)}</small>
                <b title={music.title || undefined}>{music.title || 'YouTube'}</b>
              </span>
              <button className="mbtn" aria-label={music.state === 'paused' ? 'Resume music' : 'Pause music'} onClick={() => onAction('music')}>
                {music.state === 'paused' ? <IconPlay width={15} height={15} /> : <IconPause width={15} height={15} />}
              </button>
            </div>
          )}
          <div className="acts">
            {state.locked ? (
              <span className="locked">Firm break: step away until it ends.</span>
            ) : (
              <>
                <button className="main" onClick={() => onAction('toggle')}>{running ? 'Pause' : state.status === 'paused' ? 'Resume' : 'Start'}</button>
                <button onClick={() => onAction('skip')}>{state.kind === 'focus' ? 'Abandon' : 'Skip break'}</button>
              </>
            )}
            <div className="facts">
              <span>{state.sessionsToday}/{state.goal} today</span>
              {state.skippedToday > 0 && <span className="warn">{state.skippedToday} break{state.skippedToday === 1 ? '' : 's'} skipped</span>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
