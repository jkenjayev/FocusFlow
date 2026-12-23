import { useMemo, useState } from 'react';
import { formatMinutes } from '../../core/format';
import { recentGoals, sanitizeGoal } from '../../core/goals';
import { historyDays, placeInDay, type HistoryDay } from '../../core/historyDays';
import { SessionRow } from '../SessionRow';
import { useApp } from '../context';
import { PHASE_COLOR, dayTitle } from '../phaseStyle';
import { useLang, useT } from '../useT';

const PAGE = 21;

/** The history on a phone: one line per day with its blocks on a 24-hour strip. A day opens to its sessions. */
export function MobileHistory() {
  const t = useT();
  const records = useApp((s) => s.records);
  const [goal, setGoal] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const goals = useMemo(() => recentGoals(records, 'cycle', 30), [records]);
  const days = useMemo(
    () => historyDays(goal === '' ? records : records.filter((r) => sanitizeGoal(r.cycleGoal).toLowerCase() === goal.toLowerCase())),
    [records, goal],
  );

  if (days.length === 0) return <div className="card empty"><b>{t('insights.history.emptyTitle')}</b>{t('insights.history.emptyText')}</div>;
  return (
    <>
      {goals.length > 0 && (
        <select className="input" aria-label={t('insights.history.cycleGoal')} value={goal} onChange={(e) => setGoal(e.target.value)}>
          <option value="">{t('insights.history.allGoals')}</option>
          {goals.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
      )}
      <div className="days">
        {days.slice(0, limit).map((d) => <Day key={d.key} day={d} open={open === d.key} onToggle={() => setOpen(open === d.key ? null : d.key)} />)}
      </div>
      {days.length > limit && <button className="btn" onClick={() => setLimit(limit + PAGE)}>{t('insights.history.showMore')}</button>}
    </>
  );
}

function Day({ day, open, onToggle }: { day: HistoryDay; open: boolean; onToggle: () => void }) {
  const t = useT();
  const lang = useLang();
  return (
    <section className="day" data-testid="history-day">
      <button className="day-line" aria-expanded={open} onClick={onToggle}>
        <b>{dayTitle(day.key, Date.now(), lang)}</b>
        <span className="tnum">{formatMinutes(day.focusMinutes, lang)}</span>
        <span className="day-strip" aria-hidden="true">
          {day.items.map((r) => {
            const { left, width } = placeInDay(r);
            return <i key={r.id} style={{ left: `${left * 100}%`, width: `${width * 100}%`, background: PHASE_COLOR[r.kind], opacity: r.completed ? 1 : 0.35 }} />;
          })}
        </span>
        <span className="muted small">{t('common.blocks', { count: day.blocks })}</span>
      </button>
      {open && day.items.map((r) => <SessionRow key={r.id} session={r} context={r.cycleGoal ?? ''} />)}
    </section>
  );
}
