import { useState } from 'react';
import type { CalendarInfo } from '../core/calendar';
import { SettingRow, Toggle } from './components';
import { useApp, useController } from './context';
import { useT } from './useT';

const WARN_CHOICES = [0, 5, 10, 15, 30] as const;

function label(c: CalendarInfo): string {
  return c.account && c.account !== c.title ? `${c.title} · ${c.account}` : c.title;
}

/**
 * Calendar (macOS): shows your next meeting in the menu-bar popover and writes finished focus blocks
 * into a calendar you pick. It uses the Mac's own calendars, so Google, iCloud and Exchange work as
 * soon as the account is added in System Settings. No sign-in and no token inside FocusFlow.
 */
export function CalendarRows() {
  const t = useT();
  const c = useController();
  const s = useApp((x) => x.settings);
  const cal = useApp((x) => x.calendar);
  const available = useApp((x) => x.features.calendar);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (patch: Parameters<typeof c.updateSettings>[0]) => void c.updateSettings(patch);
  if (!available) return null;

  const toggle = async (on: boolean) => {
    if (!on) {
      setProblem(null);
      await c.disableCalendar();
      return;
    }
    setBusy(true);
    const r = await c.enableCalendar();
    setBusy(false);
    setProblem(r.ok ? null : r.message);
  };

  const writable = cal.calendars.filter((x) => x.writable);
  const allIds = cal.calendars.map((x) => x.id);
  const selected = (id: string) => s.calendarReadIds.length === 0 || s.calendarReadIds.includes(id);
  const flip = (id: string) => {
    const current = s.calendarReadIds.length === 0 ? allIds : s.calendarReadIds;
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    if (next.length === 0) return; // keep at least one calendar
    set({ calendarReadIds: next.length === allIds.length ? [] : next });
  };
  const logChosen = writable.some((x) => x.id === s.calendarLogId);

  return (
    <>
      <SettingRow name={t('settings.calendar.name')} desc={t('settings.calendar.desc')}>
        <Toggle label={t('settings.calendar.label')} checked={s.calendarEnabled} onChange={(v) => void toggle(v)} />
      </SettingRow>
      {busy && <span className="chip warn" style={{ margin: '0 0 8px' }}>{t('settings.calendar.waiting')}</span>}
      {problem && <div className="banner" role="alert" style={{ margin: '2px 0 12px' }}>{problem}</div>}
      {s.calendarEnabled && (
        <div className="banner" style={{ margin: '2px 0 12px', display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gap: 8 }}>
            <div className="row between">
              <b>{t('settings.calendar.showNext')}</b>
              <Toggle label={t('settings.calendar.showNextLabel')} checked={s.calendarShowNext} onChange={(v) => set({ calendarShowNext: v })} />
            </div>
            {s.calendarShowNext && (
              <>
                <div className="row" role="group" aria-label={t('settings.calendar.readGroup')} style={{ flexWrap: 'wrap', gap: 6 }}>
                  {cal.calendars.length === 0 && <span className="muted small">{t('settings.calendar.none')}</span>}
                  {cal.calendars.map((x) => (
                    <button key={x.id} type="button" className="chip" aria-pressed={selected(x.id)} onClick={() => flip(x.id)}>{label(x)}</button>
                  ))}
                </div>
                <label className="field" style={{ maxWidth: 260 }}>
                  {t('settings.calendar.highlight')}
                  <select className="input" aria-label={t('settings.calendar.warnLabel')} value={s.calendarWarnMinutes} onChange={(e) => set({ calendarWarnMinutes: Number(e.target.value) })}>
                    {WARN_CHOICES.map((m) => <option key={m} value={m}>{m === 0 ? t('settings.calendar.never') : t('settings.calendar.minutesBefore', { m })}</option>)}
                  </select>
                </label>
              </>
            )}
          </div>

          <div style={{ display: 'grid', gap: 8 }}>
            <div className="row between">
              <b>{t('settings.calendar.logName')}</b>
              <Toggle label={t('settings.calendar.logLabel')} checked={s.calendarLogEnabled} onChange={(v) => set({ calendarLogEnabled: v })} />
            </div>
            {s.calendarLogEnabled && (
              <>
                <label className="field" style={{ maxWidth: 320 }}>
                  {t('settings.calendar.label')}
                  <select className="input" aria-label={t('settings.calendar.logSelect')} value={logChosen ? s.calendarLogId : ''} onChange={(e) => set({ calendarLogId: e.target.value })}>
                    <option value="">{t('settings.calendar.choose')}</option>
                    {writable.map((x) => <option key={x.id} value={x.id}>{label(x)}</option>)}
                  </select>
                </label>
                <span className="muted small">
                  {logChosen
                    ? t('settings.calendar.logHint')
                    : t('settings.calendar.logHintNone')}
                </span>
              </>
            )}
          </div>

          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <button className="btn sm" onClick={() => c.refreshCalendar()}>{t('settings.calendar.refresh')}</button>
            {cal.message ? (
              <span className="chip err" role="alert">{cal.message}</span>
            ) : cal.access === 'granted' ? (
              <span className="chip ok">{s.calendarShowNext ? t('settings.calendar.events', { count: cal.events.length }) : t('settings.sync.connected')}{cal.loggedCount > 0 ? ` · ${t('settings.calendar.logged', { n: cal.loggedCount })}` : ''}</span>
            ) : null}
          </div>
          <span className="muted small">{t('settings.calendar.google')}</span>
        </div>
      )}
    </>
  );
}
