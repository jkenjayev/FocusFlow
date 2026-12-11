import { beforeEach, describe, expect, it } from 'vitest';
import { MIN_RECORDED_SECONDS, TimerEngine, type EngineEvent } from './engine';
import type { SharedSettings } from './types';
import { FakeClock, shared } from './testUtils';

const MIN = 60_000;

function make(over: Partial<SharedSettings> = {}, restored?: ConstructorParameters<typeof TimerEngine>[1]) {
  const clock = new FakeClock();
  let settings = shared(over);
  let n = 0;
  const engine = new TimerEngine(
    { clock, deviceId: 'dev-1', newId: () => `id-${++n}`, getSettings: () => settings },
    restored,
  );
  const events: EngineEvent[] = [];
  engine.subscribe((e) => events.push(e));
  return { clock, engine, events, setSettings: (s: SharedSettings) => (settings = s) };
}

describe('TimerEngine', () => {
  let ctx: ReturnType<typeof make>;
  beforeEach(() => {
    ctx = make();
  });

  it('starts idle on a full focus phase', () => {
    expect(ctx.engine.getSnapshot()).toMatchObject({ kind: 'focus', status: 'idle', remainingMs: 25 * MIN });
  });

  it('pause(at) freezes the time left at the press, not at the call', () => {
    ctx.engine.start();
    ctx.clock.advance(5 * MIN);
    ctx.engine.pause(ctx.clock.now() - 30_000);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', remainingMs: 20 * MIN + 30_000 });
  });

  it('start(at) resumes from the press', () => {
    ctx.engine.start();
    ctx.engine.pause();
    ctx.clock.advance(MIN);
    ctx.engine.start(ctx.clock.now() - 15_000);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'running', remainingMs: 25 * MIN - 15_000 });
  });

  it('ignores a press time in the future, too old, or not a number', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const c = make();
      c.engine.start();
      c.clock.advance(MIN);
      c.engine.pause(bad);
      expect(c.engine.getSnapshot().remainingMs).toBe(24 * MIN);
    }
    const future = make();
    future.engine.start();
    future.clock.advance(MIN);
    future.engine.pause(future.clock.now() + 10_000);
    expect(future.engine.getSnapshot().remainingMs).toBe(24 * MIN);
    const old = make();
    old.engine.start();
    old.clock.advance(5 * MIN);
    old.engine.pause(old.clock.now() - 2 * MIN);
    expect(old.engine.getSnapshot().remainingMs).toBe(20 * MIN);
  });

  it('start(at) from idle starts now: the press time only applies to a resume', () => {
    ctx.engine.start(ctx.clock.now() - 30_000);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'running', remainingMs: 25 * MIN });
  });

  it('counts down from timestamps', () => {
    ctx.engine.start();
    ctx.clock.advance(5 * MIN);
    expect(ctx.engine.getSnapshot().remainingMs).toBe(20 * MIN);
  });

  it('completes a focus phase and moves to a short break (waiting for the user)', () => {
    ctx.engine.start();
    ctx.clock.advance(25 * MIN);
    ctx.engine.tick();
    const ended = ctx.events.find((e) => e.type === 'phaseEnded');
    expect(ended).toMatchObject({ reason: 'completed', record: { kind: 'focus', completed: true, actualSeconds: 1500 } });
    expect(ctx.engine.getSnapshot()).toMatchObject({ kind: 'shortBreak', status: 'idle', focusCountInCycle: 1 });
  });

  it('startBreakNow: ends focus early as completed (time spent) and starts the break at once', () => {
    ctx.engine.start();
    ctx.clock.advance(10 * MIN);
    ctx.engine.startBreakNow();
    const ended = ctx.events.find((e) => e.type === 'phaseEnded');
    expect(ended).toMatchObject({ reason: 'completed', record: { kind: 'focus', completed: true, actualSeconds: 600, plannedSeconds: 1500 } });
    expect(ctx.engine.getSnapshot()).toMatchObject({ kind: 'shortBreak', status: 'running', focusCountInCycle: 1 });
    expect(ctx.events.at(-1)).toMatchObject({ type: 'phaseStarted' });
  });

  it('startBreakNow: works from a paused focus using the time already spent', () => {
    ctx.engine.start();
    ctx.clock.advance(5 * MIN);
    ctx.engine.pause();
    ctx.clock.advance(30 * MIN);
    ctx.engine.startBreakNow();
    const ended = ctx.events.find((e) => e.type === 'phaseEnded');
    expect(ended).toMatchObject({ record: { actualSeconds: 300, completed: true } });
    expect(ctx.engine.getSnapshot()).toMatchObject({ kind: 'shortBreak', status: 'running' });
  });

  it('startBreakNow: the last focus of a cycle leads to the long break', () => {
    const c = make({ focusSessionsBeforeLongBreak: 1 });
    c.engine.start();
    c.clock.advance(MIN);
    c.engine.startBreakNow();
    expect(c.engine.getSnapshot()).toMatchObject({ kind: 'longBreak', status: 'running' });
  });

  it('startBreakNow: a few seconds of focus is noise (no record) but the break still starts', () => {
    ctx.engine.start();
    ctx.clock.advance((MIN_RECORDED_SECONDS - 1) * 1000);
    ctx.engine.startBreakNow();
    expect(ctx.events.find((e) => e.type === 'phaseEnded')).toMatchObject({ record: null });
    expect(ctx.engine.getSnapshot()).toMatchObject({ kind: 'shortBreak', status: 'running' });
  });

  it('startBreakNow: ignored when idle or already on a break', () => {
    ctx.engine.startBreakNow();
    expect(ctx.engine.getSnapshot()).toMatchObject({ kind: 'focus', status: 'idle' });
    ctx.engine.start();
    ctx.clock.advance(MIN);
    ctx.engine.startBreakNow();
    const before = ctx.events.length;
    ctx.engine.startBreakNow();
    expect(ctx.events.length).toBe(before);
    expect(ctx.engine.getSnapshot()).toMatchObject({ kind: 'shortBreak', status: 'running' });
  });

  it('auto-starts breaks when configured', () => {
    const c = make({ autoStartBreaks: true });
    c.engine.start();
    c.clock.advance(25 * MIN);
    c.engine.tick();
    expect(c.engine.getSnapshot()).toMatchObject({ kind: 'shortBreak', status: 'running' });
    expect(c.events.filter((e) => e.type === 'phaseStarted')).toHaveLength(2);
  });

  it('does nothing before time is up', () => {
    ctx.engine.start();
    ctx.clock.advance(25 * MIN - 1);
    ctx.engine.tick();
    expect(ctx.events.some((e) => e.type === 'phaseEnded')).toBe(false);
  });

  it('pause freezes the clock and resume continues', () => {
    ctx.engine.start();
    ctx.clock.advance(10 * MIN);
    ctx.engine.pause();
    ctx.clock.advance(60 * MIN); // away from the desk
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', remainingMs: 15 * MIN });
    ctx.engine.start();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'running', remainingMs: 15 * MIN });
    ctx.clock.advance(15 * MIN);
    ctx.engine.tick();
    const rec = ctx.events.find((e) => e.type === 'phaseEnded');
    expect(rec).toMatchObject({ record: { actualSeconds: 1500, completed: true } });
  });

  it('runs the full cycle from the brief: F S F S F S F L', () => {
    const c = make({ autoStartBreaks: true, autoStartFocus: true });
    const kinds: string[] = [];
    c.engine.subscribe((e) => {
      if (e.type === 'phaseEnded' && e.record) kinds.push(e.record.kind);
    });
    c.engine.start();
    for (let i = 0; i < 8; i++) {
      c.clock.advance(c.engine.getSnapshot().remainingMs);
      c.engine.tick();
    }
    expect(kinds).toEqual(['focus', 'shortBreak', 'focus', 'shortBreak', 'focus', 'shortBreak', 'focus', 'longBreak']);
    expect(c.engine.getSnapshot()).toMatchObject({ kind: 'focus', focusCountInCycle: 0 });
  });

  it('skipping a focus phase records an interruption and stays on focus', () => {
    ctx.engine.start();
    ctx.clock.advance(7 * MIN);
    ctx.engine.skip();
    const ended = ctx.events.find((e) => e.type === 'phaseEnded');
    expect(ended).toMatchObject({ reason: 'skipped', record: { completed: false, actualSeconds: 420 } });
    expect(ctx.engine.getSnapshot()).toMatchObject({ kind: 'focus', status: 'idle', focusCountInCycle: 0 });
  });

  it('skipping a break goes to focus without counting as a taken break', () => {
    ctx.engine.start();
    ctx.clock.advance(25 * MIN);
    ctx.engine.tick(); // now short break, idle
    ctx.engine.start();
    ctx.clock.advance(1 * MIN);
    ctx.engine.skip();
    const ended = ctx.events.filter((e) => e.type === 'phaseEnded').pop();
    expect(ended).toMatchObject({ reason: 'skipped', record: { kind: 'shortBreak', completed: false } });
    expect(ctx.engine.getSnapshot()).toMatchObject({ kind: 'focus', status: 'idle', focusCountInCycle: 1 });
  });

  it('skipping an idle break moves on to focus without a record', () => {
    ctx.engine.start();
    ctx.clock.advance(25 * MIN);
    ctx.engine.tick();
    ctx.engine.skip();
    expect(ctx.engine.getSnapshot()).toMatchObject({ kind: 'focus', status: 'idle' });
  });

  it('records a skipped break even when skipped instantly (no loophole)', () => {
    const c = make({ autoStartBreaks: true });
    c.engine.start();
    c.clock.advance(25 * MIN);
    c.engine.tick(); // short break running
    c.clock.advance(2000); // 2 seconds in
    c.engine.skip();
    const ended = c.events.filter((e) => e.type === 'phaseEnded').pop();
    expect(ended).toMatchObject({ reason: 'skipped', record: { kind: 'shortBreak', completed: false, actualSeconds: 2 } });
  });

  it('a break dismissed before it even started still counts as skipped', () => {
    ctx.engine.start();
    ctx.clock.advance(25 * MIN);
    ctx.engine.tick(); // break is idle (auto-start off)
    ctx.engine.skip();
    const ended = ctx.events.filter((e) => e.type === 'phaseEnded').pop();
    expect(ended).toMatchObject({ reason: 'skipped', record: { kind: 'shortBreak', completed: false, actualSeconds: 0, deleted: false } });
    expect(ctx.engine.getSnapshot()).toMatchObject({ kind: 'focus', status: 'idle' });
  });

  it('resetting during a break counts as a skipped break too', () => {
    const c = make({ autoStartBreaks: true });
    c.engine.start();
    c.clock.advance(25 * MIN);
    c.engine.tick();
    c.engine.reset();
    const ended = c.events.filter((e) => e.type === 'phaseEnded').pop();
    expect(ended).toMatchObject({ reason: 'reset', record: { kind: 'shortBreak', completed: false } });
  });

  it('does not record accidental starts shorter than the minimum', () => {
    ctx.engine.start();
    ctx.clock.advance((MIN_RECORDED_SECONDS - 1) * 1000);
    ctx.engine.reset();
    const ended = ctx.events.find((e) => e.type === 'phaseEnded');
    expect(ended).toMatchObject({ reason: 'reset', record: null });
  });

  it('reset returns to the first focus phase of a new cycle', () => {
    const c = make({ autoStartBreaks: false });
    c.engine.start();
    c.clock.advance(25 * MIN);
    c.engine.tick();
    c.engine.reset();
    expect(c.engine.getSnapshot()).toMatchObject({ kind: 'focus', focusCountInCycle: 0, status: 'idle' });
  });

  it('applies edited durations to an idle phase immediately, but not to a running one', () => {
    ctx.setSettings(shared({ focusMinutes: 50 }));
    ctx.engine.onSettingsChanged();
    expect(ctx.engine.getSnapshot().plannedSeconds).toBe(3000);
    ctx.engine.start();
    ctx.setSettings(shared({ focusMinutes: 10 }));
    ctx.engine.onSettingsChanged();
    expect(ctx.engine.getSnapshot().plannedSeconds).toBe(3000);
  });

  it('assigns a unique id to every phase (idempotency key for sync)', () => {
    const c = make({ autoStartBreaks: true });
    c.engine.start();
    c.clock.advance(25 * MIN);
    c.engine.tick();
    const ids = c.events.flatMap((e) => (e.type === 'phaseEnded' && e.record ? [e.record.id] : []));
    expect(ids).toEqual(['id-1']);
    expect(c.engine.getSnapshot().sessionId).toBe('id-2');
  });

  it('start is a no-op while running', () => {
    ctx.engine.start();
    ctx.engine.start();
    expect(ctx.events.filter((e) => e.type === 'phaseStarted')).toHaveLength(1);
  });

  describe('persistence', () => {
    it('restores a running timer after restart', () => {
      ctx.engine.start();
      ctx.clock.advance(5 * MIN);
      const saved = ctx.engine.serialize();
      const c2 = make({}, saved);
      c2.clock.t = ctx.clock.t;
      expect(c2.engine.getSnapshot()).toMatchObject({ status: 'running', kind: 'focus' });
      expect(c2.engine.getSnapshot().remainingMs).toBe(20 * MIN);
    });

    it('closes a phase that ended while the app was closed and hands over the record', () => {
      ctx.engine.start();
      const saved = ctx.engine.serialize();
      const c2 = make({}, saved);
      c2.clock.t = ctx.clock.t + 2 * 60 * MIN; // app was closed for 2 hours
      // Rebuild with the late clock so recovery runs at construction time.
      const late = new TimerEngine(
        { clock: c2.clock, deviceId: 'dev-1', newId: () => 'late', getSettings: () => shared() },
        saved,
      );
      const rec = late.takeRecoveredRecord();
      expect(rec).toMatchObject({ kind: 'focus', completed: true, actualSeconds: 1500 });
      expect(rec?.endedAt).toBe(saved.endsAt);
      expect(late.getSnapshot()).toMatchObject({ kind: 'shortBreak', status: 'idle' });
      expect(late.takeRecoveredRecord()).toBeNull();
    });
  });

  describe('goals', () => {
    it('stores the cycle goal and block goal with the focus record, sanitised', () => {
      ctx.engine.setGoals({ cycleGoal: '  Focus   on grammar ', blockGoal: 'Dynamic programming:\nslow practice' });
      ctx.engine.start();
      ctx.clock.advance(25 * MIN);
      ctx.engine.tick();
      const rec = ctx.events.find((e) => e.type === 'phaseEnded');
      expect(rec).toMatchObject({ record: { cycleGoal: 'Focus on grammar', blockGoal: 'Dynamic programming: slow practice' } });
    });

    it('records without goals carry no goal fields', () => {
      ctx.engine.start();
      ctx.clock.advance(25 * MIN);
      ctx.engine.tick();
      const rec = ctx.events.find((e) => e.type === 'phaseEnded');
      expect(rec).toMatchObject({ record: { completed: true } });
      expect((rec as { record: object }).record).not.toHaveProperty('cycleGoal');
      expect((rec as { record: object }).record).not.toHaveProperty('blockGoal');
    });

    it('goals survive phase changes inside a cycle (the block title is prefilled for the next block)', () => {
      const c = make({ autoStartBreaks: true });
      c.engine.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
      c.engine.start();
      c.clock.advance(25 * MIN);
      c.engine.tick();
      expect(c.engine.getSnapshot()).toMatchObject({ kind: 'shortBreak', cycleGoal: 'Grammar', blockGoal: 'Tenses' });
      c.clock.advance(5 * MIN);
      c.engine.tick();
      expect(c.engine.getSnapshot()).toMatchObject({ kind: 'focus', cycleGoal: 'Grammar', blockGoal: 'Tenses' });
    });

    it('the break record also remembers what you worked on', () => {
      const c = make({ autoStartBreaks: true });
      c.engine.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
      c.engine.start();
      c.clock.advance(25 * MIN);
      c.engine.tick();
      c.clock.advance(5 * MIN);
      c.engine.tick();
      const breakEnd = c.events.filter((e) => e.type === 'phaseEnded')[1];
      expect(breakEnd).toMatchObject({ record: { kind: 'shortBreak', cycleGoal: 'Grammar', blockGoal: 'Tenses' } });
    });

    it('a goal can be edited between blocks and applies to the next record', () => {
      const c = make({ autoStartBreaks: true, autoStartFocus: true });
      c.engine.setGoals({ blockGoal: 'Part A' });
      c.engine.start();
      c.clock.advance(25 * MIN);
      c.engine.tick();
      c.engine.setGoals({ blockGoal: 'Part B' });
      c.clock.advance(5 * MIN);
      c.engine.tick(); // break done, focus B running
      c.clock.advance(25 * MIN);
      c.engine.tick();
      const focusRecords = c.events.flatMap((e) => (e.type === 'phaseEnded' && e.record?.kind === 'focus' ? [e.record.blockGoal] : []));
      expect(focusRecords).toEqual(['Part A', 'Part B']);
    });

    it('the cycle goal is cleared when the cycle ends (after the long break)', () => {
      const c = make({ autoStartBreaks: true, autoStartFocus: true, focusSessionsBeforeLongBreak: 2 });
      c.engine.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
      c.engine.start();
      for (let i = 0; i < 4; i++) {
        c.clock.advance(c.engine.getSnapshot().remainingMs);
        c.engine.tick(); // F S F L
      }
      // The long break just completed, so a new cycle began.
      expect(c.engine.getSnapshot()).toMatchObject({ kind: 'focus', focusCountInCycle: 0, cycleGoal: '', blockGoal: '' });
    });

    it('reset starts a fresh cycle without goals', () => {
      ctx.engine.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
      ctx.engine.reset();
      expect(ctx.engine.getSnapshot()).toMatchObject({ cycleGoal: '', blockGoal: '' });
    });

    it('goals persist across a restart and old saved files without goals still load', () => {
      ctx.engine.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
      ctx.engine.start();
      const saved = ctx.engine.serialize();
      const c2 = make({}, saved);
      c2.clock.t = ctx.clock.t;
      expect(c2.engine.getSnapshot()).toMatchObject({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
      const { cycleGoal: _a, blockGoal: _b, ...old } = saved;
      const c3 = make({}, old);
      expect(c3.engine.getSnapshot()).toMatchObject({ cycleGoal: '', blockGoal: '' });
    });

    it('a skipped break keeps the goals in its record', () => {
      const c = make({ autoStartBreaks: true });
      c.engine.setGoals({ cycleGoal: 'Grammar' });
      c.engine.start();
      c.clock.advance(25 * MIN);
      c.engine.tick();
      c.engine.skip();
      const ended = c.events.filter((e) => e.type === 'phaseEnded').pop();
      expect(ended).toMatchObject({ record: { kind: 'shortBreak', completed: false, cycleGoal: 'Grammar' } });
    });
  });
});
