import { useMemo, useState } from 'react';
import { formatMinutes } from '../core/format';
import { goalStats, rangeStart } from '../core/goals';
import { assessBreakHealth, computeDashboard, skipRate, type PeriodTotals } from '../core/stats';
import { BarChart, TimerRing } from './components';
import { IconAlert, IconFlame, IconHeart } from './Icons';
import { useApp } from './context';
import { shortDayLabel } from './phaseStyle';
import { useLang, useT } from './useT';

type Range = 'today' | 'week' | 'month' | 'allTime';
const RANGES: Array<{ id: Range; labelKey: string }> = [
  { id: 'today', labelKey: 'common.today' },
  { id: 'week', labelKey: 'insights.range.week' },
  { id: 'month', labelKey: 'insights.range.month' },
  { id: 'allTime', labelKey: 'insights.range.allTime' },
];

export function DashboardView() {
  const t = useT();
  const lang = useLang();
  const fm = (minutes: number) => formatMinutes(minutes, lang);
  const records = useApp((s) => s.records);
  const settings = useApp((s) => s.settings);
  const [range, setRange] = useState<Range>('week');
  const [goalBy, setGoalBy] = useState<'cycle' | 'block'>('cycle');

  const d = useMemo(() => computeDashboard(records, Date.now(), settings.dailyGoalSessions, 14), [records, settings.dailyGoalSessions]);
  const totals: PeriodTotals = d[range];
  const hasData = d.allTime.focusSessions + d.allTime.interruptedFocus + d.allTime.shortBreaks + d.allTime.longBreaks > 0;
  const goals = useMemo(() => goalStats(records, rangeStart(range, Date.now()), goalBy), [records, range, goalBy]);
  const maxGoal = Math.max(1, ...goals.map((g) => g.focusMinutes));
  const health = assessBreakHealth(totals, d.today.skippedBreaks, t);
  const rangeKey = RANGES.find((r) => r.id === range)?.labelKey;
  const rangeLabel = rangeKey ? t(rangeKey).toLowerCase() : '';
  const maxHour = Math.max(1, ...d.byHour);
  const bestHour = d.byHour.indexOf(Math.max(...d.byHour));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t('insights.dashboard.title')}</h1>
          <p className="sub">{t('insights.dashboard.subtitle')}</p>
        </div>
        <div className="seg" role="group" aria-label={t('insights.range.label')}>
          {RANGES.map((r) => (
            <button key={r.id} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>{t(r.labelKey)}</button>
          ))}
        </div>
      </div>

      {!hasData ? (
        <div className="card empty">
          <b>{t('insights.empty.title')}</b>
          {t('insights.empty.text')}
        </div>
      ) : (
        <>
          <section className={`health ${health.level === 'alert' ? 'alert' : health.level === 'good' || health.level === 'none' ? 'good' : ''}`} aria-label={t('insights.health.aria')} role="status">
            <div className="badge">{health.level === 'alert' || health.level === 'warn' ? <IconAlert /> : <IconHeart />}</div>
            <div><b>{t('insights.health.heading', { range: rangeLabel, title: health.title })}</b><p>{health.message}</p></div>
            <div className="big tnum">{Math.round(health.rate * 100)}%<small>{t('insights.health.rateLabel')}</small></div>
          </section>

          <div className="grid cols-4">
            <Kpi label={t('insights.kpi.focusTime')} value={fm(totals.focusMinutes)} note={t('insights.kpi.completedSessions', { count: totals.focusSessions })} />
            <Kpi label={t('insights.kpi.shortBreaks')} value={String(totals.shortBreaks)} note={t('insights.kpi.minEach', { n: settings.shortBreakMinutes })} />
            <Kpi label={t('insights.kpi.longBreaks')} value={String(totals.longBreaks)} note={t('insights.kpi.minEach', { n: settings.longBreakMinutes })} />
            <Kpi label={t('insights.kpi.skippedBreaks')} value={String(totals.skippedBreaks)} note={totals.skippedBreaks === 0 ? t('insights.kpi.noneWellDone') : t('insights.kpi.pctOfBreaks', { pct: Math.round(skipRate(totals) * 100) })} tone={health.level === 'alert' ? 'alert' : totals.skippedBreaks > 0 ? 'warn' : undefined} />
          </div>

          <section className="card" aria-label={t('insights.goals.aria')}>
            <div className="card-title">
              <h2>{t('insights.goals.title', { range: rangeLabel })}</h2>
              <div className="seg" role="group" aria-label={t('insights.goals.typeAria')}>
                <button aria-pressed={goalBy === 'cycle'} onClick={() => setGoalBy('cycle')}>{t('insights.goals.cycle')}</button>
                <button aria-pressed={goalBy === 'block'} onClick={() => setGoalBy('block')}>{t('insights.goals.block')}</button>
              </div>
            </div>
            {goals.length === 0 ? (
              <p className="muted">{t('insights.goals.empty')}</p>
            ) : (
              <table className="goal-table">
                <thead><tr><th>{t('insights.goals.colGoal')}</th><th>{t('insights.kpi.focusTime')}</th><th>{t('insights.goals.colBlocks')}</th><th aria-hidden="true" /></tr></thead>
                <tbody>
                  {goals.map((g) => (
                    <tr key={g.goal || '__none__'}>
                      <td>{g.goal || <span className="muted">{t('insights.noGoal')}</span>}</td>
                      <td className="tnum">{fm(g.focusMinutes)}</td>
                      <td className="tnum">{g.completedBlocks}{g.interruptedBlocks > 0 && <span className="muted"> {t('insights.goals.interrupted', { count: g.interruptedBlocks })}</span>}</td>
                      <td style={{ width: '32%' }}><div className="pop-bar"><i style={{ width: `${Math.round((g.focusMinutes / maxGoal) * 100)}%` }} /></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <div className="grid cols-2 pair">
            <section className="card" aria-label={t('insights.daily.aria')}>
              <div className="card-title"><h2>{t('insights.daily.title')}</h2><span className="chip focus">{t('insights.daily.chip', { done: d.today.focusSessions, goal: settings.dailyGoalSessions })}</span></div>
              <div className="row" style={{ gap: 22 }}>
                <TimerRing size={120} stroke={11} progress={Math.min(1, d.goalProgress)} color="var(--focus)" label={t('insights.daily.ringLabel')}>
                  <b className="tnum" style={{ fontSize: 24 }}>{Math.round(Math.min(1, d.goalProgress) * 100)}%</b>
                </TimerRing>
                <div style={{ display: 'grid', gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}><IconFlame style={{ color: 'var(--warn)' }} /><b>{d.streakDays}</b> {t('insights.daily.streak', { count: d.streakDays })}</div>
                  <div className="muted small">{t('insights.daily.bestStreak', { count: d.bestStreakDays })}</div>
                  <div className="muted small">{t('insights.daily.completionRate', { pct: Math.round(d.completionRate * 100) })}</div>
                </div>
              </div>
            </section>

            <section className="card" aria-label={t('insights.quality.aria')}>
              <div className="card-title"><h2>{t('insights.quality.title')}</h2></div>
              <div className="grid cols-2">
                <Kpi label={t('insights.quality.avgSession')} value={fm(d.averageFocusMinutes)} note={t('insights.quality.avgSessionNote')} />
                <Kpi label={t('insights.quality.breakTime')} value={fm(totals.breakMinutes)} note={t('insights.quality.breakTimeNote')} />
                <Kpi label={t('common.interrupted')} value={String(totals.interruptedFocus)} note={t('insights.quality.interruptedNote')} />
                <Kpi label={t('insights.quality.completion')} value={`${Math.round(d.completionRate * 100)}%`} note={t('insights.quality.completionNote')} />
              </div>
            </section>
          </div>

          <section className="card">
            <div className="card-title"><h2>{t('insights.chart.focus.title')}</h2></div>
            <BarChart
              ariaLabel={t('insights.chart.focus.aria')}
              color="var(--focus)"
              data={d.daily.map((x, i) => ({
                label: shortDayLabel(x.day, lang),
                value: x.focusMinutes,
                tooltip: `${x.day}: ${fm(x.focusMinutes)} · ${t('common.sessions', { count: x.focusSessions })} · ${t('common.breaks', { count: x.shortBreaks + x.longBreaks })}`,
                highlight: i === d.daily.length - 1,
              }))}
            />
          </section>

          {d.daily.some((x) => x.skippedBreaks > 0) && (
            <section className="card" style={{ borderColor: 'rgba(var(--warn-rgb), .5)' }}>
              <div className="card-title"><h2>{t('insights.chart.skipped.title')}</h2><span className="chip skip">{t('insights.chart.skipped.chip')}</span></div>
              <BarChart
                ariaLabel={t('insights.chart.skipped.aria')}
                color="var(--warn)"
                height={140}
                data={d.daily.map((x, i) => ({
                  label: shortDayLabel(x.day, lang),
                  value: x.skippedBreaks,
                  tooltip: t('insights.chart.skipped.tooltip', { day: x.day, skipped: x.skippedBreaks, taken: x.shortBreaks + x.longBreaks }),
                  highlight: i === d.daily.length - 1,
                }))}
              />
            </section>
          )}

          <section className="card">
            <div className="card-title">
              <h2>{t('insights.hours.title')}</h2>
              {d.byHour.some((v) => v > 0) && <span className="chip">{t('insights.hours.peak', { time: `${String(bestHour).padStart(2, '0')}:00` })}</span>}
            </div>
            <div className="hours" role="img" aria-label={t('insights.hours.aria')}>
              {d.byHour.map((v, h) => (
                <div key={h} title={`${String(h).padStart(2, '0')}:00 · ${fm(v)}`} style={{ opacity: v === 0 ? 0.07 : 0.2 + 0.8 * (v / maxHour) }} />
              ))}
            </div>
            <div className="hour-labels"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
          </section>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, note, tone }: { label: string; value: string; note: string; tone?: 'warn' | 'alert' }) {
  return (
    <div className={`card kpi${tone ? ` ${tone}` : ''}`}>
      <div className="label">{label}</div>
      <div className="value tnum">{value}</div>
      <div className="note">{note}</div>
    </div>
  );
}
