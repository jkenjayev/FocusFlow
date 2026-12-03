import { useState } from 'react';
import { formatClock } from '../core/format';
import type { IslandState } from '../core/island';
import { authorOf, quoteById, quoteText } from '../core/quotes';
import { isLang, translate, type Lang } from '../i18n';
import { untilLabel, upcomingNote } from '../core/calendar';
import { Equalizer, musicLabel, soundIsPlaying } from './Equalizer';
import { MusicProgress } from './MusicProgress';
import { islandSeconds } from './IslandView';
import { IconAlert, IconCalendar, IconChart, IconHeart, IconFlame, IconLock, IconPause, IconPlay, IconReset } from './Icons';

export type PopoverAction = 'toggle' | 'skip' | 'break' | 'open' | 'settings' | 'dashboard' | 'redo' | 'close' | 'like' | 'music' | 'quit';

export interface PopoverViewProps {
  state: IslandState;
  now: number;
  onAction: (id: PopoverAction) => void;
  /** Jump to this many seconds in the background video (the progress bar is then clickable). */
  onSeek?: (seconds: number) => void;
}

/** "1h 40m" / "1 ч 40 мин" / "1 soat 40 daq". */
function durationLabel(lang: Lang, totalMinutes: number): string {
  const m = Math.round(totalMinutes);
  if (m < 60) return translate(lang, 'windows.dur.minutes', { n: m });
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? translate(lang, 'windows.dur.hours', { n: h }) : translate(lang, 'windows.dur.hoursMinutes', { h, m: r });
}

const COLOR = { focus: 'var(--focus)', shortBreak: 'var(--short)', longBreak: 'var(--long)' } as const;

/**
 * The card that drops from the menu-bar timer: phase, big countdown, cycle dots, one round
 * play/pause button, and a summary of the day. It sits above every other window.
 */
export function PopoverView({ state, now, onAction, onSeek }: PopoverViewProps) {
  const [menu, setMenu] = useState(false);
  const seconds = islandSeconds(state, now);
  const running = state.status === 'running';
  // The popover is its own window: its language comes from the state it is sent (English if absent).
  const lang: Lang = isLang(state.lang) ? state.lang : 'en';
  const tr = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);
  const label = tr(`phase.${state.kind}`);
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
        <button className="pop-tool round" aria-label={tr('common.close')} title={tr('common.close')} onClick={() => act('close')}>×</button>
        <span style={{ flex: 1 }} />
        {!state.locked && (
          <button className="pop-tool" aria-label={tr('windows.pop.redo')} title={tr('windows.pop.redoHint')} onClick={() => act('redo')}><IconReset width={19} height={19} /></button>
        )}
        <button className="pop-tool" aria-label={tr('windows.pop.openDashboard')} title={tr('windows.pop.openDashboard')} onClick={() => act('dashboard')}><IconChart width={19} height={19} /></button>
        <button className="pop-tool" aria-label={tr('windows.pop.moreOptions')} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋮</button>
        {menu && (
          <div className="pop-menu" role="menu">
            <button role="menuitem" onClick={() => act('open')}>{tr('windows.pop.openApp')}</button>
            <button role="menuitem" onClick={() => act('dashboard')}>{tr('windows.pop.dashboard')}</button>
            <button role="menuitem" onClick={() => act('settings')}>{tr('windows.pop.settings')}</button>
            {!state.locked && <button role="menuitem" onClick={() => act('redo')}>{tr('windows.pop.redo')}</button>}
            {!state.locked && <button role="menuitem" onClick={() => act('skip')}>{tr(state.kind === 'focus' ? 'windows.pop.abandon' : 'windows.skipBreak')}</button>}
            <button role="menuitem" className="danger" onClick={() => act('quit')}>{tr('windows.pop.quit')}</button>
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

      <div className="pop-time" aria-label={tr('windows.timeLeft', { phase: label })}>{formatClock(seconds)}</div>

      <div className="pop-dots" aria-label={tr('windows.pop.dotsLabel', { done: state.cycleDone, total: state.cycleLength })}>
        {Array.from({ length: state.cycleLength }, (_, i) => (
          <i key={i} className={i < state.cycleDone ? 'done' : i === state.cycleDone && state.kind === 'focus' ? 'now' : ''} />
        ))}
        <i className={`long${state.kind === 'longBreak' ? ' now' : ''}`} title={tr('phase.longBreak')} />
      </div>

      {state.locked ? (
        <div className="pop-lock"><IconLock width={15} height={15} /> {tr('windows.firmNote')}</div>
      ) : (
        <button className="pop-play" aria-label={tr(running ? 'common.pause' : state.status === 'paused' ? 'common.resume' : 'common.start')} onClick={() => act('toggle')}>
          {running ? <IconPause width={22} height={22} /> : <IconPlay width={22} height={22} />}
        </button>
      )}
      {state.kind === 'focus' && state.status !== 'idle' && !state.locked && (
        <button className="pop-break" onClick={() => act('break')}>{tr('windows.startBreak')}</button>
      )}

      {state.music && (
        <div className={`pop-music${soundIsPlaying(state.music) ? ' on' : ''}${state.music.silent ? ' silent' : ''}`}>
          <Equalizer active={soundIsPlaying(state.music)} />
          <span className="pop-music-text">
            <small>{musicLabel(state.music.state, lang, state.music.silent, state.music.ad)}</small>
            <b title={state.music.title || undefined}>{state.music.title || 'YouTube'}</b>
          </span>
          <button
            className="pop-music-btn"
            aria-label={tr(state.music.state === 'paused' ? 'windows.music.resume' : 'windows.music.pause')}
            onClick={() => act('music')}
          >
            {state.music.state === 'paused' ? <IconPlay width={16} height={16} /> : <IconPause width={16} height={16} />}
          </button>
          <MusicProgress position={state.music.position} duration={state.music.duration} lang={lang} onSeek={onSeek} />
        </div>
      )}

      {next && (
        <div className={`pop-next${next.conflict ? ' conflict' : next.soon ? ' soon' : ''}`} role="status">
          <IconCalendar width={15} height={15} />
          <span className="pop-next-text">
            <b>{next.title || tr('windows.pop.event')}</b> · {untilLabel(next.minutes, next.ongoing, lang)}
          </span>
          {next.conflict && <em>{tr('windows.pop.conflict')}</em>}
        </div>
      )}

      {quote && (
        <div className="pop-quote">
          <p>“{quoteText(quote, lang)}”</p>
          <div className="row between">
            <span>— {authorOf(quote, lang)}</span>
            <button className={`pop-heart${state.quoteLiked ? ' on' : ''}`} aria-pressed={state.quoteLiked} aria-label={tr(state.quoteLiked ? 'windows.quote.unlike' : 'windows.quote.like')} onClick={() => act('like')}>
              <IconHeart width={16} height={16} fill={state.quoteLiked ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>
      )}

      <dl className="pop-summary">
        <div><dt>{tr('windows.pop.focusToday')}</dt><dd className="tnum">{durationLabel(lang, state.focusMinutesToday)}</dd></div>
        <div>
          <dt>{tr('windows.pop.sessions')}</dt>
          <dd className="tnum">{state.sessionsToday}/{state.goal}</dd>
          <div className="pop-bar" role="progressbar" aria-label={tr('windows.pop.dailyGoal')} aria-valuenow={goalPct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${goalPct}%` }} /></div>
        </div>
        <div><dt>{tr('windows.pop.breaksTaken')}</dt><dd className="tnum">{state.breaksTakenToday}</dd></div>
        {state.skippedToday > 0 && (
          <div className="pop-warn"><dt><IconAlert width={13} height={13} /> {tr('windows.pop.breaksSkipped')}</dt><dd className="tnum">{state.skippedToday}</dd></div>
        )}
        <div><dt><IconFlame width={13} height={13} style={{ color: 'var(--warn)' }} /> {tr('windows.pop.streak')}</dt><dd className="tnum">{tr('common.days', { count: state.streakDays })}</dd></div>
        <div><dt>{tr('windows.pop.longBreakIn')}</dt><dd className="tnum">{state.kind === 'longBreak' ? tr('windows.pop.now') : untilLong <= 1 ? tr('windows.pop.nextBreak') : tr('common.sessions', { count: untilLong })}</dd></div>
      </dl>
    </div>
  );
}
