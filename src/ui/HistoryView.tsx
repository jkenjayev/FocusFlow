import { useMemo, useState } from 'react';
import { localDayKey, formatMinutes } from '../core/format';
import { NO_GOAL, recentGoals, sanitizeGoal } from '../core/goals';
import type { SessionRecord } from '../core/types';
import { PHASE_COLOR, dayTitle, phaseLabel, timeOfDay } from './phaseStyle';
import { IconTrash } from './Icons';
import { useApp, useController } from './context';

const PAGE = 60;

type Group = { key: string; title: string; items: SessionRecord[] };

export function HistoryView() {
  const c = useController();
  const records = useApp((s) => s.records);
  const [limit, setLimit] = useState(PAGE);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [by, setBy] = useState<'day' | 'goal'>('day');
  const [goal, setGoal] = useState('');

  const visible = useMemo(() => records.filter((r) => !r.deleted).sort((a, b) => b.startedAt - a.startedAt), [records]);
  const goals = useMemo(() => recentGoals(records, 'cycle', 30), [records]);
  const filtered = useMemo(
    () => (goal === '' ? visible : visible.filter((r) => sanitizeGoal(r.cycleGoal).toLowerCase() === goal.toLowerCase())),
    [visible, goal],
  );

  const groups = useMemo<Group[]>(() => {
    const m = new Map<string, Group>();
    for (const r of filtered.slice(0, limit)) {
      const cycle = sanitizeGoal(r.cycleGoal);
      const key = by === 'day' ? localDayKey(r.startedAt) : cycle.toLowerCase();
      const title = by === 'day' ? dayTitle(key) : cycle || NO_GOAL;
      const g = m.get(key) ?? { key, title, items: [] };
      g.items.push(r);
      m.set(key, g);
    }
    return [...m.values()];
  }, [filtered, limit, by]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>History</h1>
          <p className="sub">{filtered.length} sessions{goal ? ` for “${goal}”` : ' recorded'}. Removing one here removes it on all synced devices.</p>
        </div>
        <div className="seg" role="group" aria-label="Group history">
          <button aria-pressed={by === 'day'} onClick={() => setBy('day')}>By day</button>
          <button aria-pressed={by === 'goal'} onClick={() => setBy('goal')}>By goal</button>
        </div>
      </div>

      {goals.length > 0 && (
        <div className="row" style={{ gap: 10 }}>
          <label className="muted small" htmlFor="goal-filter">Cycle goal</label>
          <select id="goal-filter" className="input" style={{ width: 280 }} value={goal} onChange={(e) => setGoal(e.target.value)}>
            <option value="">All goals</option>
            {goals.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="card empty"><b>Nothing here yet</b>Completed and interrupted sessions will show up here.</div>
      ) : (
        <div className="card">
          {groups.map((g) => {
            const focus = g.items.filter((r) => r.kind === 'focus');
            const minutes = focus.reduce((n, r) => n + r.actualSeconds / 60, 0);
            return (
              <div key={g.key} data-testid="history-group">
                <div className="day-head">
                  {g.title}
                  {by === 'goal' && <span className="muted"> · {formatMinutes(minutes)} · {focus.filter((r) => r.completed).length} blocks</span>}
                </div>
                {g.items.map((r) => (
                  <div className={`session${!r.completed && r.kind !== 'focus' ? ' skipped' : ''}`} key={r.id}>
                    <div className="swatch" style={{ background: PHASE_COLOR[r.kind], opacity: r.completed ? 1 : 0.4 }} />
                    <div className="main">
                      <b>{phaseLabel(r.kind)}{r.blockGoal ? <span className="goal-title"> · {r.blockGoal}</span> : null}</b>
                      <span className="tnum">
                        {by === 'goal' ? `${dayTitle(localDayKey(r.startedAt))} · ` : r.cycleGoal ? `${r.cycleGoal} · ` : ''}
                        {timeOfDay(r.startedAt)} – {timeOfDay(r.endedAt)} · {Math.round(r.actualSeconds / 60)} of {Math.round(r.plannedSeconds / 60)} min
                        {!r.completed && r.kind !== 'focus' ? ' · you missed this rest' : ''}
                      </span>
                    </div>
                    <span className={`chip ${r.completed ? 'ok' : r.kind === 'focus' ? 'warn' : 'skip'}`}>{r.completed ? 'Completed' : r.kind === 'focus' ? 'Interrupted' : '⚠ Break skipped'}</span>
                    {confirm === r.id ? (
                      <button className="btn sm danger" onClick={() => { c.deleteSession(r.id); setConfirm(null); }}>Delete?</button>
                    ) : (
                      <button className="btn sm ghost" aria-label="Delete session" onClick={() => setConfirm(r.id)}><IconTrash /></button>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
          {filtered.length > limit && <div className="row" style={{ justifyContent: 'center', paddingTop: 10 }}><button className="btn sm" onClick={() => setLimit(limit + PAGE)}>Show more</button></div>}
        </div>
      )}
    </div>
  );
}
