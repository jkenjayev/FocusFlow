import { beforeEach, describe, expect, it } from 'vitest';
import { CalendarSync, REFRESH_EVERY_MS, type CalendarSettings, type CalendarView } from './calendarSync';
import { fakePlatform, type FakeEnv } from './testPlatform';
import type { SessionRecord } from '../core/types';

const NOW = 1_700_000_000_000;
const MIN = 60_000;

let env: FakeEnv;
let clock: { t: number };
let settings: CalendarSettings;
let views: CalendarView[];
let sync: CalendarSync;

const rec = (over: Partial<SessionRecord> = {}): SessionRecord => ({
  id: 'sess-1', kind: 'focus', startedAt: NOW - 25 * MIN, endedAt: NOW, plannedSeconds: 1500, actualSeconds: 1500, completed: true,
  deviceId: 'd', deleted: false, updatedAt: NOW, blockGoal: 'Genitive case', ...over,
});

const make = () =>
  new CalendarSync({ port: env.platform.calendar, kv: env.kv, now: () => clock.t, getSettings: () => settings, onChange: (v) => void views.push(v) });

beforeEach(() => {
  env = fakePlatform();
  env.cal.access = 'granted';
  clock = { t: NOW };
  views = [];
  settings = { calendarEnabled: true, calendarLogEnabled: true, calendarLogId: 'cal-google', calendarReadIds: [], calendarShowNext: true, calendarWarnMinutes: 10 };
  sync = make();
});

describe('enable (permission)', () => {
  it('asks once when undecided and succeeds when allowed', async () => {
    env.cal.access = 'notDetermined';
    expect(await sync.enable()).toEqual({ ok: true });
    expect(env.calls.filter((c) => c === 'calendar:request')).toHaveLength(1);
  });

  it('does not ask again when already allowed', async () => {
    expect(await sync.enable()).toEqual({ ok: true });
    expect(env.calls).not.toContain('calendar:request');
  });

  it('explains how to fix a refusal', async () => {
    env.cal.access = 'notDetermined';
    env.cal.grant = false;
    const r = await sync.enable();
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.message).toContain('System Settings');
  });

  it('never asks again once macOS has said no, but still explains', async () => {
    env.cal.access = 'denied';
    const r = await sync.enable();
    expect(env.calls).not.toContain('calendar:request');
    expect(r).toMatchObject({ ok: false });
  });

  it('write-only access is not enough to read events', async () => {
    env.cal.access = 'writeOnly';
    const r = await sync.enable();
    expect(r.ok === false && r.message).toContain('Full Access');
  });

  it('reports a failing permission prompt', async () => {
    env.cal.access = 'notDetermined';
    env.failing.add('calendar:request');
    expect(await sync.enable()).toEqual({ ok: false, message: 'prompt failed' });
  });
});

describe('refresh', () => {
  it('loads calendars and the next 24 hours of events from the chosen calendars', async () => {
    env.cal.events = [
      { id: 'e1', title: 'Standup', startsAt: NOW + 20 * MIN, endsAt: NOW + 35 * MIN, allDay: false, calendarId: 'cal-google', calendarTitle: 'Work' },
      { id: 'e2', title: 'Dentist', startsAt: NOW + 60 * MIN, endsAt: NOW + 90 * MIN, allDay: false, calendarId: 'cal-icloud', calendarTitle: 'Home' },
    ];
    settings = { ...settings, calendarReadIds: ['cal-google'] };
    await sync.refresh();
    expect(sync.getView().calendars.map((c) => c.id)).toContain('cal-google');
    expect(sync.getView().events.map((e) => e.title)).toEqual(['Standup']);
    expect(env.cal.queries[0]).toEqual({ from: NOW, to: NOW + 24 * 3_600_000, ids: ['cal-google'] });
    expect(sync.getView()).toMatchObject({ access: 'granted', message: null, lastRefreshAt: NOW });
  });

  it('does not read events when "show next event" is off, but still lists calendars', async () => {
    settings = { ...settings, calendarShowNext: false };
    await sync.refresh();
    expect(env.cal.queries).toHaveLength(0);
    expect(sync.getView().calendars.length).toBeGreaterThan(0);
  });

  it('does nothing and clears the view while disabled', async () => {
    await sync.refresh();
    settings = { ...settings, calendarEnabled: false };
    await sync.refresh();
    expect(sync.getView()).toMatchObject({ events: [], calendars: [], access: 'unknown' });
  });

  it('shows the permission message and no events without access', async () => {
    env.cal.access = 'denied';
    await sync.refresh();
    expect(sync.getView().events).toEqual([]);
    expect(sync.getView().message).toContain('Privacy & Security');
    expect(env.calls).not.toContain('calendar:upcoming');
  });

  it('keeps going and reports it when events cannot be read', async () => {
    env.failing.add('calendar:upcoming');
    await sync.refresh();
    expect(sync.getView().message).toBe('events failed');
    expect(sync.getView().calendars.length).toBeGreaterThan(0);
  });

  it('refreshIfStale reads again only after five minutes', async () => {
    await sync.refresh();
    const n = () => env.calls.filter((c) => c === 'calendar:upcoming').length;
    expect(n()).toBe(1);
    clock.t += REFRESH_EVERY_MS - 1;
    sync.refreshIfStale();
    await sync.refresh().catch(() => undefined);
    expect(n()).toBe(2); // only the explicit refresh
    clock.t += REFRESH_EVERY_MS;
    sync.refreshIfStale();
    await new Promise((r) => setTimeout(r, 0));
    expect(n()).toBe(3);
  });

  it('refreshIfStale does nothing while disabled', async () => {
    settings = { ...settings, calendarEnabled: false };
    sync.refreshIfStale();
    await new Promise((r) => setTimeout(r, 0));
    expect(env.calls).toHaveLength(0);
  });
});

describe('logSession', () => {
  it('writes a finished focus block to the chosen calendar', async () => {
    await sync.logSession(rec());
    expect(env.cal.logged).toEqual([{ calendarId: 'cal-google', uid: 'sess-1', title: 'Focus: Genitive case', startsAt: NOW - 25 * MIN, endsAt: NOW }]);
    expect(sync.getView().loggedCount).toBe(1);
  });

  it('marks a block that was stopped early', async () => {
    await sync.logSession(rec({ completed: false, actualSeconds: 600 }));
    expect(env.cal.logged[0]?.title).toBe('Focus: Genitive case (stopped early)');
  });

  it.each([
    ['a break', { kind: 'shortBreak' as const }],
    ['an accidental start', { actualSeconds: 20, completed: false }],
    ['a deleted record', { deleted: true }],
    ['a block with no duration', { startedAt: NOW, endedAt: NOW }],
  ])('does not log %s', async (_n, over) => {
    await sync.logSession(rec(over));
    expect(env.cal.logged).toHaveLength(0);
  });

  it.each([
    ['calendar sync is off', { calendarEnabled: false }],
    ['logging is off', { calendarLogEnabled: false }],
    ['no calendar is chosen', { calendarLogId: '' }],
  ])('does nothing when %s', async (_n, over) => {
    settings = { ...settings, ...over };
    await sync.logSession(rec());
    expect(env.cal.logged).toHaveLength(0);
    expect(env.calls).toHaveLength(0);
  });

  it('keeps a block that failed and writes it at the next refresh, once', async () => {
    env.failing.add('calendar:log');
    await sync.logSession(rec());
    expect(env.cal.logged).toHaveLength(0);
    expect(sync.getView().message).toContain('Could not add a focus block');
    expect(env.kv.data.get('calendar-pending.json')).toContain('sess-1');
    env.failing.delete('calendar:log');
    await sync.refresh();
    await sync.refresh();
    expect(env.cal.logged).toHaveLength(1);
    expect(env.kv.data.has('calendar-pending.json')).toBe(false);
    expect(sync.getView().message).toBeNull();
  });

  it('survives a restart: waiting blocks are loaded from disk', async () => {
    env.failing.add('calendar:log');
    await sync.logSession(rec());
    env.failing.delete('calendar:log');
    const again = make();
    await again.load();
    await again.refresh();
    expect(env.cal.logged.map((l) => l.uid)).toEqual(['sess-1']);
  });

  it('logging the same block twice sends it once while it is waiting', async () => {
    env.failing.add('calendar:log');
    await sync.logSession(rec());
    await sync.logSession(rec());
    env.failing.delete('calendar:log');
    await sync.refresh();
    expect(env.cal.logged).toHaveLength(1);
  });

  it('gives up on a block that never succeeds, so one bad block cannot block the others', async () => {
    env.failing.add('calendar:log');
    await sync.logSession(rec({ id: 'bad' }));
    for (let i = 0; i < 5; i++) await sync.refresh();
    env.failing.delete('calendar:log');
    await sync.logSession(rec({ id: 'good' }));
    expect(env.cal.logged.map((l) => l.uid)).toEqual(['good']);
  });

  it('writes waiting blocks oldest first', async () => {
    env.failing.add('calendar:log');
    await sync.logSession(rec({ id: 'a' }));
    await sync.logSession(rec({ id: 'b' }));
    env.failing.delete('calendar:log');
    await sync.refresh();
    expect(env.cal.logged.map((l) => l.uid)).toEqual(['a', 'b']);
  });

  it('ignores a corrupt saved queue', async () => {
    await env.kv.set('calendar-pending.json', '{not json');
    await expect(sync.load()).resolves.toBeUndefined();
    await env.kv.set('calendar-pending.json', JSON.stringify([{ uid: 5 }, { uid: 'ok', calendarId: 'c', title: 't', startsAt: 1, endsAt: 2 }]));
    await sync.load();
    await sync.refresh();
    expect(env.cal.logged.map((l) => l.uid)).toEqual(['ok']);
  });
});
