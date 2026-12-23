import type { SessionRecord } from '../core/types';
import { useState } from 'react';
import { IconTrash } from './Icons';
import { useController } from './context';
import { PHASE_COLOR, phaseLabel, timeOfDay } from './phaseStyle';
import { useLang, useT } from './useT';

/** One session in the history. `context` comes before the times (its day or its cycle goal). */
export function SessionRow({ session: r, context }: { session: SessionRecord; context: string }) {
  const t = useT();
  const lang = useLang();
  const c = useController();
  const [confirming, setConfirming] = useState(false);
  const skipped = !r.completed && r.kind !== 'focus';
  return (
    <div className={`session${skipped ? ' skipped' : ''}`}>
      <div className="swatch" style={{ background: PHASE_COLOR[r.kind], opacity: r.completed ? 1 : 0.4 }} />
      <div className="main">
        <b>{phaseLabel(r.kind, lang)}{r.blockGoal ? <span className="goal-title"> · {r.blockGoal}</span> : null}</b>
        <span className="tnum">
          {context ? `${context} · ` : ''}
          {t('insights.history.rowTime', {
            from: timeOfDay(r.startedAt, lang),
            to: timeOfDay(r.endedAt, lang),
            actual: Math.round(r.actualSeconds / 60),
            planned: Math.round(r.plannedSeconds / 60),
          })}
          {skipped ? ` · ${t('insights.history.missedRest')}` : ''}
        </span>
      </div>
      <span className={`chip ${r.completed ? 'ok' : r.kind === 'focus' ? 'warn' : 'skip'}`}>{r.completed ? t('common.completed') : r.kind === 'focus' ? t('common.interrupted') : t('insights.history.breakSkipped')}</span>
      {confirming ? (
        <button className="btn sm danger" onClick={() => c.deleteSession(r.id)}>{t('insights.history.confirmDelete')}</button>
      ) : (
        <button className="btn sm ghost" aria-label={t('insights.history.deleteAria')} onClick={() => setConfirming(true)}><IconTrash /></button>
      )}
    </div>
  );
}
