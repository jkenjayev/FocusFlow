import { useMemo, useState } from 'react';
import { formatMinutes } from '../../core/format';
import { goalStats, rangeStart } from '../../core/goals';
import { assessBreakHealth, computeDashboard } from '../../core/stats';
import { BarChart } from '../components';
import { useApp, useController } from '../context';
import { shortDayLabel } from '../phaseStyle';
import { useLang, useT } from '../useT';
import { MobileHistory } from './MobileHistory';
import { Pips } from './Pips';

const RANGES = [
  { id: 'today', label: 'common.today' },
  { id: 'week', label: 'insights.range.week' },
  { id: 'month', label: 'insights.range.month' },
  { id: 'allTime', label: 'insights.range.allTime' },
] as const;
type Range = (typeof RANGES)[number]['id'];

/** Progress on a phone: how it is going (dashboard) and what happened (history), one tab with two sides. */
export function MobileProgressView() {
  const c = useController();
  const t = useT();
  const history = useApp((s) => s.tab === 'history');
  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('phone.progress.title')}</h1>
        <div className="seg" role="group" aria-label={t('phone.progress.title')}>
          <button aria-pressed={!history} onClick={() => c.setTab('dashboard')}>{t('phone.progress.overview')}</button>
          <button aria-pressed={history} onClick={() => c.setTab('history')}>{t('shell.nav.history')}</button>
        </div>
      </div>
      {history ? <MobileHistory /> : <Overview />}
    </div>
  );
}

function Overview() {
  const t = useT();
  const lang = useLang();
  const records = useApp((s) => s.records);
  const target = useApp((s) => s.settings.dailyGoalSessions);
  const [range, setRange] = useState<Range>('week');
  const d = useMemo(() => computeDashboard(records, Date.now(), target, 14), [records, target]);
  const goals = useMemo(() => goalStats(records, rangeStart(range, Date.now()), 'cycle').slice(0, 8), [records, range]);
  const totals = d[range];
  const health = assessBreakHealth(totals, d.today.skippedBreaks, t);
  const most = Math.max(1, ...goals.map((g) => g.focusMinutes));
  const time = (minutes: number) => formatMinutes(minutes, lang);

  if (records.every((r) => r.deleted)) return <div className="card empty"><b>{t('insights.empty.title')}</b>{t('insights.empty.text')}</div>;
  return (
    <>
      <section className="po-today" aria-label={t('common.today')}>
        <p><b className="tnum">{time(d.today.focusMinutes)}</b> {t('phone.progress.focusedToday')}</p>
        <Pips done={d.today.focusSessions} total={target} />
        <p className="muted">
          {t('phone.done.today', { done: d.today.focusSessions, goal: target })}
          {d.streakDays > 1 && <>. {t('phone.progress.streak', { count: d.streakDays })}</>}
        </p>
      </section>

      <section className="card">
        <h2>{t('insights.chart.focus.title')}</h2>
        <BarChart
          ariaLabel={t('insights.chart.focus.aria')} color="var(--focus)" width={330} height={170}
          data={d.daily.map((x, i) => ({ label: shortDayLabel(x.day, lang), value: x.focusMinutes, tooltip: `${x.day}: ${time(x.focusMinutes)}`, highlight: i === d.daily.length - 1 }))}
        />
      </section>

      <div className="seg" role="group" aria-label={t('insights.range.label')}>
        {RANGES.map((r) => <button key={r.id} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>{t(r.label)}</button>)}
      </div>

      <section className="card">
        <div className="po-total"><h2>{t('phone.progress.byGoal')}</h2><b className="tnum">{time(totals.focusMinutes)}</b></div>
        {goals.length === 0 && <p className="muted">{t('insights.goals.empty')}</p>}
        <ul className="po-goals">
          {goals.map((g) => (
            <li key={g.goal || '__none__'}>
              <span>{g.goal || t('insights.noGoal')}</span><span className="tnum">{time(g.focusMinutes)}</span>
              <i aria-hidden="true" style={{ width: `${(g.focusMinutes / most) * 100}%` }} />
            </li>
          ))}
        </ul>
      </section>

      <section className="card po-breaks">
        <h2>{health.title}</h2>
        <p className="muted">{health.message}</p>
      </section>
    </>
  );
}
