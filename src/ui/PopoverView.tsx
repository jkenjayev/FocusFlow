import { useState } from 'react';
import { formatClock, formatMinutes } from '../core/format';
import type { IslandState } from '../core/island';
import { PHASE_LABEL } from '../core/types';
import { authorOf, quoteById } from '../core/quotes';
import { untilLabel, upcomingNote } from '../core/calendar';
import { Equalizer, musicLabel } from './Equalizer';
import { islandSeconds } from './IslandView';
import { IconAlert, IconCalendar, IconChart, IconHeart, IconFlame, IconLock, IconPause, IconPlay, IconReset } from './Icons';

export type PopoverAction = 'toggle' | 'skip' | 'open' | 'settings' | 'dashboard' | 'redo' | 'close' | 'like' | 'music' | 'quit';

export interface PopoverViewProps {
  state: IslandState;
  now: number;
  onAction: (id: PopoverAction) => void;
}

const COLOR = { focus: 'var(--focus)', shortBreak: 'var(--short)', longBreak: 'var(--long)' } as const;

/**
 * The card that drops from the menu-bar timer: phase, big countdown, cycle dots, one round
 * play/pause button, and a summary of the day. It sits above every other window.
 */
export function PopoverView({ state, now, onAction }: PopoverViewProps) {
  const [menu, setMenu] = useState(false);
  const seconds = islandSeconds(state, now);
  const running = state.status === 'running';
  const label = PHASE_LABEL[state.kind];
  const untilLong = Math.max(0, state.cycleLength - state.cycleDone);
  const quote = quoteById(state.quoteId);
  // The next meeting, and whether this focus block would still be running when it starts.
  const focusEndsAt = state.kind === 'focus' ? (state.endsAt ?? now + state.remainingMs) : null;
  const next = state.nextEvent
    ? upcomingNote([{ ...state.nextEvent, allDay: false }], now, { focusEndsAt, warnMinutes: state.calendarWarnMinutes })
    : null;
  const goalPct = state.goal > 0 ? Math.min(100, Math.round((state.sessionsToday / state.goal) * 100)) : 0;
  const act = (id: PopoverAction) => {
    setMenu(false);
    onAction(id);
  };

  return (
    <div className="pop" data-kind={state.kind} style={{ ['--c' as string]: COLOR[state.kind] }}>
      {/* Hover the card (or click the three dots) to reveal the toolbar. */}
      <div className="pop-tools" data-open={menu}>
        <button className="pop-tool round" aria-label="Close" title="Close" onClick={() => act('close')}>×</button>
        <span style={{ flex: 1 }} />
        {!state.locked && (
          <button className="pop-tool" aria-label="Redo cycle" title="Redo the same cycle from the start" onClick={() => act('redo')}><IconReset width={19} height={19} /></button>
        )}
        <button className="pop-tool" aria-label="Open dashboard" title="Open dashboard" onClick={() => act('dashboard')}><IconChart width={19} height={19} /></button>
        <button className="pop-tool" aria-label="More options" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋮</button>
        {menu && (
          <div className="pop-menu" role="menu">
            <button role="menuitem" onClick={() => act('open')}>Open FocusFlow</button>
            <button role="menuitem" onClick={() => act('dashboard')}>Dashboard</button>
            <button role="menuitem" onClick={() => act('settings')}>Settings</button>
            {!state.locked && <button role="menuitem" onClick={() => act('redo')}>Redo cycle</button>}
            {!state.locked && <button role="menuitem" onClick={() => act('skip')}>{state.kind === 'focus' ? 'Abandon session' : 'Skip break'}</button>}
            <button role="menuitem" className="danger" onClick={() => act('quit')}>Quit FocusFlow</button>
          </div>
        )}
      </div>

      <div className="pop-head"><span className="pop-title">{label}</span></div>
      {(state.cycleGoal || state.blockGoal) && (
        <div className="pop-goals">
          {state.blockGoal && <b>{state.blockGoal}</b>}
          {state.cycleGoal && <span>{state.cycleGoal}</span>}
        </div>
      )}

      <div className="pop-time" aria-label={`${label} time left`}>{formatClock(seconds)}</div>

      <div className="pop-dots" aria-label={`${state.cycleDone} of ${state.cycleLength} focus sessions done`}>
        {Array.from({ length: state.cycleLength }, (_, i) => (
          <i key={i} className={i < state.cycleDone ? 'done' : i === state.cycleDone && state.kind === 'focus' ? 'now' : ''} />
        ))}
        <i className={`long${state.kind === 'longBreak' ? ' now' : ''}`} title="Long break" />
      </div>

      {state.locked ? (
        <div className="pop-lock"><IconLock width={15} height={15} /> Firm break: step away until it ends.</div>
      ) : (
        <button className="pop-play" aria-label={running ? 'Pause' : state.status === 'paused' ? 'Resume' : 'Start'} onClick={() => act('toggle')}>
          {running ? <IconPause width={22} height={22} /> : <IconPlay width={22} height={22} />}
        </button>
      )}

      {state.music && (
        <div className={`pop-music${state.music.state === 'playing' ? ' on' : ''}`}>
          <Equalizer active={state.music.state === 'playing'} />
          <span className="pop-music-text">
            <small>{musicLabel(state.music.state)}</small>
            <b title={state.music.title || undefined}>{state.music.title || 'YouTube'}</b>
          </span>
          <button
            className="pop-music-btn"
            aria-label={state.music.state === 'paused' ? 'Resume music' : 'Pause music'}
            onClick={() => act('music')}
          >
            {state.music.state === 'paused' ? <IconPlay width={16} height={16} /> : <IconPause width={16} height={16} />}
          </button>
        </div>
      )}

      {next && (
        <div className={`pop-next${next.conflict ? ' conflict' : next.soon ? ' soon' : ''}`} role="status">
          <IconCalendar width={15} height={15} />
          <span className="pop-next-text">
            <b>{next.title || 'Event'}</b> · {untilLabel(next.minutes, next.ongoing)}
          </span>
          {next.conflict && <em>Focus runs into it</em>}
        </div>
      )}

      {quote && (
        <div className="pop-quote">
          <p>“{quote.text}”</p>
          <div className="row between">
            <span>— {authorOf(quote)}</span>
            <button className={`pop-heart${state.quoteLiked ? ' on' : ''}`} aria-pressed={state.quoteLiked} aria-label={state.quoteLiked ? 'Remove from liked quotes' : 'Like this quote'} onClick={() => act('like')}>
              <IconHeart width={16} height={16} fill={state.quoteLiked ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>
      )}

      <dl className="pop-summary">
        <div><dt>Focus today</dt><dd className="tnum">{formatMinutes(state.focusMinutesToday)}</dd></div>
        <div>
          <dt>Sessions</dt>
          <dd className="tnum">{state.sessionsToday}/{state.goal}</dd>
          <div className="pop-bar" role="progressbar" aria-label="Daily goal" aria-valuenow={goalPct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${goalPct}%` }} /></div>
        </div>
        <div><dt>Breaks taken</dt><dd className="tnum">{state.breaksTakenToday}</dd></div>
        {state.skippedToday > 0 && (
          <div className="pop-warn"><dt><IconAlert width={13} height={13} /> Breaks skipped</dt><dd className="tnum">{state.skippedToday}</dd></div>
        )}
        <div><dt><IconFlame width={13} height={13} style={{ color: 'var(--warn)' }} /> Streak</dt><dd className="tnum">{state.streakDays} day{state.streakDays === 1 ? '' : 's'}</dd></div>
        <div><dt>Long break in</dt><dd className="tnum">{state.kind === 'longBreak' ? 'now' : untilLong <= 1 ? 'next break' : `${untilLong} sessions`}</dd></div>
      </dl>
    </div>
  );
}
