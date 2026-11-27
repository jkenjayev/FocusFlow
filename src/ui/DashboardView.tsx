import { useMemo, useState } from 'react';
import { formatMinutes } from '../core/format';
import { NO_GOAL, goalStats, rangeStart } from '../core/goals';
import { assessBreakHealth, computeDashboard, skipRate, type PeriodTotals } from '../core/stats';
import { BarChart, TimerRing } from './components';
import { IconAlert, IconFlame, IconHeart } from './Icons';
import { useApp } from './context';

type Range = 'today' | 'week' | 'month' | 'allTime';
const RANGES: Array<{ id: Range; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: '7 days' },
  { id: 'month', label: '30 days' },
  { id: 'allTime', label: 'All time' },
];

export function DashboardView() {
  const records = useApp((s) => s.records);
  const settings = useApp((s) => s.settings);
  const [range, setRange] = useState<Range>('week');
  const [goalBy, setGoalBy] = useState<'cycle' | 'block'>('cycle');

  const d = useMemo(() => computeDashboard(records, Date.now(), settings.dailyGoalSessions, 14), [records, settings.dailyGoalSessions]);
  const t: PeriodTotals = d[range];
  const hasData = d.allTime.focusSessions + d.allTime.interruptedFocus + d.allTime.shortBreaks + d.allTime.longBreaks > 0;
  const goals = useMemo(() => goalStats(records, rangeStart(range, Date.now()), goalBy), [records, range, goalBy]);
  const maxGoal = Math.max(1, ...goals.map((g) => g.focusMinutes));
  const health = assessBreakHealth(t, d.today.skippedBreaks);
  const rangeLabel = RANGES.find((r) => r.id === range)?.label.toLowerCase() ?? '';
  const maxHour = Math.max(1, ...d.byHour);
  const bestHour = d.byHour.indexOf(Math.max(...d.byHour));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="sub">Your focus, breaks and habits, in one place.</p>
        </div>
        <div className="seg" role="group" aria-label="Time range">
          {RANGES.map((r) => (
            <button key={r.id} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>{r.label}</button>
          ))}
        </div>
      </div>

      {!hasData ? (
        <div className="card empty">
          <b>No sessions yet</b>
          Finish your first focus block and your dashboard fills up. Everything is saved on this device and synced to Notion when connected.
        </div>
      ) : (
        <>
          <section className={`health ${health.level === 'alert' ? 'alert' : health.level === 'good' || health.level === 'none' ? 'good' : ''}`} aria-label="Break health" role="status">
            <div className="badge">{health.level === 'alert' || health.level === 'warn' ? <IconAlert /> : <IconHeart />}</div>
            <div><b>Break health · {rangeLabel}: {health.title}</b><p>{health.message}</p></div>
            <div className="big tnum">{Math.round(health.rate * 100)}%<small>breaks skipped</small></div>
          </section>

          <div className="grid cols-4">
            <Kpi label="Focus time" value={formatMinutes(t.focusMinutes)} note={`${t.focusSessions} completed sessions`} />
            <Kpi label="Short breaks taken" value={String(t.shortBreaks)} note={`${settings.shortBreakMinutes} min each (current setting)`} />
            <Kpi label="Long breaks taken" value={String(t.longBreaks)} note={`${settings.longBreakMinutes} min each (current setting)`} />
            <Kpi label="Skipped breaks" value={String(t.skippedBreaks)} note={t.skippedBreaks === 0 ? 'none, well done' : `${Math.round(skipRate(t) * 100)}% of all breaks`} tone={health.level === 'alert' ? 'alert' : t.skippedBreaks > 0 ? 'warn' : undefined} />
          </div>

          <section className="card" aria-label="Time per goal">
            <div className="card-title">
              <h2>Time per goal · {rangeLabel}</h2>
              <div className="seg" role="group" aria-label="Goal type">
                <button aria-pressed={goalBy === 'cycle'} onClick={() => setGoalBy('cycle')}>Cycle goals</button>
                <button aria-pressed={goalBy === 'block'} onClick={() => setGoalBy('block')}>Block goals</button>
              </div>
            </div>
            {goals.length === 0 ? (
              <p className="muted">No focus blocks in this period.</p>
            ) : (
              <table className="goal-table">
                <thead><tr><th>Goal</th><th>Focus time</th><th>Blocks</th><th aria-hidden="true" /></tr></thead>
                <tbody>
                  {goals.map((g) => (
                    <tr key={g.goal || '__none__'}>
                      <td>{g.goal || <span className="muted">{NO_GOAL}</span>}</td>
                      <td className="tnum">{formatMinutes(g.focusMinutes)}</td>
                      <td className="tnum">{g.completedBlocks}{g.interruptedBlocks > 0 && <span className="muted"> (+{g.interruptedBlocks} interrupted)</span>}</td>
                      <td style={{ width: '32%' }}><div className="pop-bar"><i style={{ width: `${Math.round((g.focusMinutes / maxGoal) * 100)}%` }} /></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <div className="grid cols-2">
            <section className="card" aria-label="Daily goal">
              <div className="card-title"><h2>Today&apos;s goal</h2><span className="chip focus">{d.today.focusSessions}/{settings.dailyGoalSessions} sessions</span></div>
              <div className="row" style={{ gap: 22 }}>
                <TimerRing size={120} stroke={11} progress={Math.min(1, d.goalProgress)} color="var(--focus)" label="Daily goal progress">
                  <b className="tnum" style={{ fontSize: 24 }}>{Math.round(Math.min(1, d.goalProgress) * 100)}%</b>
                </TimerRing>
                <div style={{ display: 'grid', gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}><IconFlame style={{ color: 'var(--warn)' }} /><b>{d.streakDays}</b> day streak</div>
                  <div className="muted small">Best streak: {d.bestStreakDays} day{d.bestStreakDays === 1 ? '' : 's'}</div>
                  <div className="muted small">Completion rate: {Math.round(d.completionRate * 100)}%</div>
                </div>
              </div>
            </section>

            <section className="card" aria-label="Quality">
              <div className="card-title"><h2>Focus quality</h2></div>
              <div className="grid cols-2">
                <Kpi label="Avg. session" value={formatMinutes(d.averageFocusMinutes)} note="across completed + interrupted" />
                <Kpi label="Break time" value={formatMinutes(t.breakMinutes)} note="actually taken" />
                <Kpi label="Interrupted" value={String(t.interruptedFocus)} note="focus blocks ended early" />
                <Kpi label="Completion" value={`${Math.round(d.completionRate * 100)}%`} note="focus blocks finished" />
              </div>
            </section>
          </div>

          <section className="card">
            <div className="card-title"><h2>Focus minutes, last 14 days</h2></div>
            <BarChart
              ariaLabel="Focus minutes per day for the last 14 days"
              color="var(--focus)"
              data={d.daily.map((x, i) => ({
                label: new Date(`${x.day}T00:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' }),
                value: x.focusMinutes,
                tooltip: `${x.day}: ${formatMinutes(x.focusMinutes)} · ${x.focusSessions} sessions · ${x.shortBreaks + x.longBreaks} breaks`,
                highlight: i === d.daily.length - 1,
              }))}
            />
          </section>

          {d.daily.some((x) => x.skippedBreaks > 0) && (
            <section className="card" style={{ borderColor: 'rgba(var(--warn-rgb), .5)' }}>
              <div className="card-title"><h2>Skipped breaks, last 14 days</h2><span className="chip skip">Needs attention</span></div>
              <BarChart
                ariaLabel="Skipped breaks per day for the last 14 days"
                color="var(--warn)"
                height={140}
                data={d.daily.map((x, i) => ({
                  label: new Date(`${x.day}T00:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' }),
                  value: x.skippedBreaks,
                  tooltip: `${x.day}: ${x.skippedBreaks} skipped · ${x.shortBreaks + x.longBreaks} taken`,
                  highlight: i === d.daily.length - 1,
                }))}
              />
            </section>
          )}

          <section className="card">
            <div className="card-title">
              <h2>When you focus best</h2>
              {d.byHour.some((v) => v > 0) && <span className="chip">Peak around {String(bestHour).padStart(2, '0')}:00</span>}
            </div>
            <div className="hours" role="img" aria-label="Focus minutes by hour of day">
              {d.byHour.map((v, h) => (
                <div key={h} title={`${String(h).padStart(2, '0')}:00 · ${formatMinutes(v)}`} style={{ opacity: v === 0 ? 0.07 : 0.2 + 0.8 * (v / maxHour) }} />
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
