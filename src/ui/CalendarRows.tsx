import { useState } from 'react';
import type { CalendarInfo } from '../core/calendar';
import { SettingRow, Toggle } from './components';
import { useApp, useController } from './context';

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
      <SettingRow name="Calendar (Mac Calendar, Google, iCloud…)" desc="Shows your next meeting in the menu-bar popover, warns when a focus block would run into it, and can write each finished focus block into a calendar. Uses the calendars already on this Mac, so there is nothing to sign in to.">
        <Toggle label="Calendar" checked={s.calendarEnabled} onChange={(v) => void toggle(v)} />
      </SettingRow>
      {busy && <span className="chip warn" style={{ margin: '0 0 8px' }}>Waiting for your answer to the macOS prompt…</span>}
      {problem && <div className="banner" role="alert" style={{ margin: '2px 0 12px' }}>{problem}</div>}
      {s.calendarEnabled && (
        <div className="banner" style={{ margin: '2px 0 12px', display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gap: 8 }}>
            <div className="row between">
              <b>Show my next event</b>
              <Toggle label="Show next event" checked={s.calendarShowNext} onChange={(v) => set({ calendarShowNext: v })} />
            </div>
            {s.calendarShowNext && (
              <>
                <div className="row" role="group" aria-label="Calendars to read" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {cal.calendars.length === 0 && <span className="muted small">No calendars found yet.</span>}
                  {cal.calendars.map((x) => (
                    <button key={x.id} type="button" className="chip" aria-pressed={selected(x.id)} onClick={() => flip(x.id)}>{label(x)}</button>
                  ))}
                </div>
                <label className="field" style={{ maxWidth: 260 }}>
                  Highlight it
                  <select className="input" aria-label="Warn before an event" value={s.calendarWarnMinutes} onChange={(e) => set({ calendarWarnMinutes: Number(e.target.value) })}>
                    {WARN_CHOICES.map((m) => <option key={m} value={m}>{m === 0 ? 'Never' : `${m} minutes before`}</option>)}
                  </select>
                </label>
              </>
            )}
          </div>

          <div style={{ display: 'grid', gap: 8 }}>
            <div className="row between">
              <b>Write finished focus blocks to a calendar</b>
              <Toggle label="Log focus blocks" checked={s.calendarLogEnabled} onChange={(v) => set({ calendarLogEnabled: v })} />
            </div>
            {s.calendarLogEnabled && (
              <>
                <label className="field" style={{ maxWidth: 320 }}>
                  Calendar
                  <select className="input" aria-label="Calendar for focus blocks" value={logChosen ? s.calendarLogId : ''} onChange={(e) => set({ calendarLogId: e.target.value })}>
                    <option value="">Choose a calendar…</option>
                    {writable.map((x) => <option key={x.id} value={x.id}>{label(x)}</option>)}
                  </select>
                </label>
                <span className="muted small">
                  {logChosen
                    ? 'Each focus block (at least one minute) becomes an event named after its goal. Breaks are never written.'
                    : 'Nothing is written until you choose a calendar. Tip: make a new calendar called FocusFlow in the Calendar app so these events stay separate.'}
                </span>
              </>
            )}
          </div>

          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <button className="btn sm" onClick={() => c.refreshCalendar()}>Refresh now</button>
            {cal.message ? (
              <span className="chip err" role="alert">{cal.message}</span>
            ) : cal.access === 'granted' ? (
              <span className="chip ok">{s.calendarShowNext ? `${cal.events.length} event${cal.events.length === 1 ? '' : 's'} in the next 24 h` : 'Connected'}{cal.loggedCount > 0 ? ` · ${cal.loggedCount} logged` : ''}</span>
            ) : null}
          </div>
          <span className="muted small">Google Calendar: add your Google account in System Settings → Internet Accounts and switch on Calendars. It then appears in this list.</span>
        </div>
      )}
    </>
  );
}
