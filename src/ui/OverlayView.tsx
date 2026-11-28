import { sanitizeGoal } from '../core/goals';
import { authorOf, quoteById, quoteText } from '../core/quotes';
import { THEMES, type ThemeId } from '../core/types';
import { isLang, translate, type Lang } from '../i18n';
import { IconHeart } from './Icons';

import { useState } from 'react';

export interface OverlayParams {
  kind: 'shortBreak' | 'longBreak' | 'quote';
  endsAt: number;
  /** false in firm break mode: no skip button exists. */
  allowSkip: boolean;
  theme: ThemeId;
  /** Language of this window's text (the overlay is a separate page). */
  lang: Lang;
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
    lang: isLang(q.get('lang')) ? (q.get('lang') as Lang) : 'en',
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

/** The tip for this break (stable for a given end time), in the window's language (English by default). */
export function tipFor(endsAt: number, lang: Lang = 'en'): string {
  const i = Math.floor(endsAt / 60_000) % BREAK_TIPS.length;
  return lang === 'en' ? (BREAK_TIPS[i] as string) : translate(lang, `windows.tip.${i + 1}`);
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
  const lang = params.lang ?? 'en';
  const tr = (key: string) => translate(lang, key);
  if (params.kind === 'quote') return <QuoteScreen params={params} onLike={onLike} onStart={onStart} onClose={onClose} />;
  return (
    <div className="overlay" data-kind={params.kind}>
      <div className="inner">
        <div className="kind">{tr(params.kind === 'longBreak' ? 'phase.longBreak' : 'phase.shortBreak')}</div>
        <div className="big tnum" aria-live="off">{clock}</div>
        {(params.goal || params.cycle) && (
          <div className="ov-goal">
            {params.goal && <div><span>{tr('windows.overlay.workedOn')}</span> <b>{params.goal}</b></div>}
            {params.cycle && <div><span>{tr('windows.overlay.cycleGoal')}</span> <b>{params.cycle}</b></div>}
          </div>
        )}
        <p className="tip">{tipFor(params.endsAt, lang)}</p>
        {params.allowSkip ? (
          <>
            {/* Mouse / trackpad click only: no keyboard shortcut, so a break is never skipped by accident. */}
            <button className="btn" onClick={onSkip}>{tr('windows.skipBreak')}</button>
            <div className="hint">{tr('windows.overlay.hintSkip')}</div>
          </>
        ) : (
          <div className="hint">{tr('windows.overlay.hintFirm')}</div>
        )}
      </div>
    </div>
  );
}

function QuoteScreen({ params, onLike, onStart, onClose }: Pick<OverlayViewProps, 'params' | 'onLike' | 'onStart' | 'onClose'>) {
  const lang = params.lang ?? 'en';
  const tr = (key: string) => translate(lang, key);
  const quote = quoteById(params.quoteId);
  const [liked, setLiked] = useState(params.liked);
  if (!quote) return null;
  return (
    <div className="overlay" data-kind="quote">
      <div className="inner quote-screen">
        <div className="kind">{tr('windows.overlay.welcome')}</div>
        <blockquote>“{quoteText(quote, lang)}”</blockquote>
        <cite>— {authorOf(quote, lang)}</cite>
        {params.goal && <div className="ov-goal"><div><span>{tr('windows.overlay.nextBlock')}</span> <b>{params.goal}</b></div></div>}
        <div className="row" style={{ justifyContent: 'center', gap: 10 }}>
          <button className={`btn like${liked ? ' on' : ''}`} aria-pressed={liked} aria-label={tr(liked ? 'windows.quote.unlike' : 'windows.quote.like')} onClick={() => { setLiked(!liked); onLike?.(); }}>
            <IconHeart width={18} height={18} fill={liked ? 'currentColor' : 'none'} /> {tr(liked ? 'windows.overlay.liked' : 'windows.overlay.like')}
          </button>
          <button className="btn primary" autoFocus onClick={onStart}>{tr('windows.overlay.startFocus')}</button>
          <button className="btn" aria-label={tr('common.close')} onClick={onClose}>{tr('common.close')}</button>
        </div>
      </div>
    </div>
  );
}
