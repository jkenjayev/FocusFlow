import { sanitizeGoal } from '../core/goals';
import { authorOf, quoteById } from '../core/quotes';
import { THEMES, type ThemeId } from '../core/types';
import { IconHeart } from './Icons';

import { useState } from 'react';

export interface OverlayParams {
  kind: 'shortBreak' | 'longBreak' | 'quote';
  endsAt: number;
  /** false in firm break mode: no skip button exists. */
  allowSkip: boolean;
  theme: ThemeId;
  /** What you just worked on / what the cycle is about (break screens). */
  goal: string;
  cycle: string;
  quoteId: string | null;
  liked: boolean;
}

export const BREAK_TIPS = [
  'Look at something 20 feet away for 20 seconds.',
  'Stand up, roll your shoulders and stretch your neck.',
  'Drink a glass of water.',
  'Take five slow breaths: in through the nose, out through the mouth.',
  'Walk to a window and look outside.',
  'Relax your jaw and unclench your hands.',
  'Close your eyes for a moment. You are doing great.',
];

/** Strictly validates the query string: the overlay is opened by the app, but never trust a URL. */
export function parseOverlayParams(search: string): OverlayParams | null {
  const q = new URLSearchParams(search);
  const kind = q.get('kind');
  const endsAt = Number(q.get('endsAt'));
  if ((kind !== 'shortBreak' && kind !== 'longBreak' && kind !== 'quote') || !Number.isFinite(endsAt) || endsAt <= 0) return null;
  const quoteId = q.get('quote');
  if (kind === 'quote' && !quoteById(quoteId)) return null;
  const t = q.get('theme');
  const theme = (THEMES as readonly string[]).includes(t ?? '') ? (t as ThemeId) : 'aurora';
  return {
    kind,
    endsAt,
    allowSkip: q.get('skip') === '1',
    theme,
    goal: sanitizeGoal(q.get('goal')),
    cycle: sanitizeGoal(q.get('cycle')),
    quoteId: kind === 'quote' ? quoteId : null,
    liked: q.get('liked') === '1',
  };
}

/**
 * Whether the app should take the overlay down by itself. A break closes only as a safety net
 * (the main window is gone). The quote screen NEVER closes on its own: it waits for the user.
 */
export function overlayShouldAutoClose(params: Pick<OverlayParams, 'kind' | 'endsAt'>, now: number): boolean {
  if (params.kind === 'quote') return false;
  return now > params.endsAt + 15_000;
}

export function tipFor(endsAt: number): string {
  return BREAK_TIPS[Math.floor(endsAt / 60_000) % BREAK_TIPS.length] as string;
}

export interface OverlayViewProps {
  params: OverlayParams;
  clock: string;
  onSkip: () => void;
  /** Quote screen only. */
  onLike?: () => void;
  onStart?: () => void;
  onClose?: () => void;
}

export function OverlayView({ params, clock, onSkip, onLike, onStart, onClose }: OverlayViewProps) {
  if (params.kind === 'quote') return <QuoteScreen params={params} onLike={onLike} onStart={onStart} onClose={onClose} />;
  return (
    <div className="overlay" data-kind={params.kind}>
      <div className="inner">
        <div className="kind">{params.kind === 'longBreak' ? 'Long break' : 'Short break'}</div>
        <div className="big tnum" aria-live="off">{clock}</div>
        {(params.goal || params.cycle) && (
          <div className="ov-goal">
            {params.goal && <div><span>You worked on</span> <b>{params.goal}</b></div>}
            {params.cycle && <div><span>Cycle goal</span> <b>{params.cycle}</b></div>}
          </div>
        )}
        <p className="tip">{tipFor(params.endsAt)}</p>
        {params.allowSkip ? (
          <>
            {/* Mouse / trackpad click only: no keyboard shortcut, so a break is never skipped by accident. */}
            <button className="btn" onClick={onSkip}>Skip break</button>
            <div className="hint">Skipped breaks are counted in your dashboard. Regular breaks protect your eyes and back.</div>
          </>
        ) : (
          <div className="hint">Firm break: step away from the screen. Your next focus block starts after this break.</div>
        )}
      </div>
    </div>
  );
}

function QuoteScreen({ params, onLike, onStart, onClose }: Pick<OverlayViewProps, 'params' | 'onLike' | 'onStart' | 'onClose'>) {
  const quote = quoteById(params.quoteId);
  const [liked, setLiked] = useState(params.liked);
  if (!quote) return null;
  return (
    <div className="overlay" data-kind="quote">
      <div className="inner quote-screen">
        <div className="kind">Welcome back</div>
        <blockquote>“{quote.text}”</blockquote>
        <cite>— {authorOf(quote)}</cite>
        {params.goal && <div className="ov-goal"><div><span>Next block</span> <b>{params.goal}</b></div></div>}
        <div className="row" style={{ justifyContent: 'center', gap: 10 }}>
          <button className={`btn like${liked ? ' on' : ''}`} aria-pressed={liked} aria-label={liked ? 'Remove from liked quotes' : 'Like this quote'} onClick={() => { setLiked(!liked); onLike?.(); }}>
            <IconHeart width={18} height={18} fill={liked ? 'currentColor' : 'none'} /> {liked ? 'Liked' : 'Like'}
          </button>
          <button className="btn primary" autoFocus onClick={onStart}>Start focus</button>
          <button className="btn" aria-label="Close" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
