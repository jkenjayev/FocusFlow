import { useMemo, useState } from 'react';
import { localDayKey, formatMinutes } from '../core/format';
import { recentGoals, sanitizeGoal } from '../core/goals';
import type { SessionRecord } from '../core/types';
import { SessionRow } from './SessionRow';
import { useApp } from './context';
import { dayTitle } from './phaseStyle';
import { useLang, useT } from './useT';

const PAGE = 60;

type Group = { key: string; title: string; items: SessionRecord[] };

export function HistoryView() {
  const t = useT();
  const lang = useLang();
  const records = useApp((s) => s.records);
  const [limit, setLimit] = useState(PAGE);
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
      const title = by === 'day' ? dayTitle(key, Date.now(), lang) : cycle || t('insights.noGoal');
      const g = m.get(key) ?? { key, title, items: [] };
      g.items.push(r);
      m.set(key, g);
    }
    return [...m.values()];
  }, [filtered, limit, by, lang, t]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t('insights.history.title')}</h1>
          <p className="sub">{goal ? t('insights.history.subtitleGoal', { count: filtered.length, goal }) : t('insights.history.subtitleAll', { count: filtered.length })}</p>
        </div>
        <div className="seg" role="group" aria-label={t('insights.history.groupAria')}>
          <button aria-pressed={by === 'day'} onClick={() => setBy('day')}>{t('insights.history.byDay')}</button>
          <button aria-pressed={by === 'goal'} onClick={() => setBy('goal')}>{t('insights.history.byGoal')}</button>
        </div>
      </div>

      {goals.length > 0 && (
        <div className="filter-row">
          <label className="muted small" htmlFor="goal-filter">{t('insights.history.cycleGoal')}</label>
          <select id="goal-filter" className="input" value={goal} onChange={(e) => setGoal(e.target.value)}>
            <option value="">{t('insights.history.allGoals')}</option>
            {goals.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="card empty"><b>{t('insights.history.emptyTitle')}</b>{t('insights.history.emptyText')}</div>
      ) : (
        <div className="card">
          {groups.map((g) => {
            const focus = g.items.filter((r) => r.kind === 'focus');
            const minutes = focus.reduce((n, r) => n + r.actualSeconds / 60, 0);
            return (
              <div key={g.key} data-testid="history-group">
                <div className="day-head">
                  {g.title}
                  {by === 'goal' && <span className="muted"> · {formatMinutes(minutes, lang)} · {t('common.blocks', { count: focus.filter((r) => r.completed).length })}</span>}
                </div>
                {g.items.map((r) => (
                  <SessionRow key={r.id} session={r} context={by === 'goal' ? dayTitle(localDayKey(r.startedAt), Date.now(), lang) : r.cycleGoal ?? ''} />
                ))}
              </div>
            );
          })}
          {filtered.length > limit && <div className="row" style={{ justifyContent: 'center', paddingTop: 10 }}><button className="btn sm" onClick={() => setLimit(limit + PAGE)}>{t('insights.history.showMore')}</button></div>}
        </div>
      )}
    </div>
  );
}
