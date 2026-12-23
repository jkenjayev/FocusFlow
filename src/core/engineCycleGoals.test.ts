import { describe, expect, it } from 'vitest';
import { TimerEngine, type PersistedEngine } from './engine';
import { FakeClock, shared } from './testUtils';

/** One focus block, then the long break: the shortest cycle. */
function inLongBreak(autoStartFocus = false) {
  const clock = new FakeClock();
  let n = 0;
  const deps = { clock, deviceId: 'd', newId: () => `id-${n++}`, getSettings: () => shared({ focusSessionsBeforeLongBreak: 1, autoStartFocus }) };
  const engine = new TimerEngine(deps);
  engine.setGoals({ cycleGoal: 'Old cycle', blockGoal: 'Old block' });
  const finishPhase = () => {
    engine.start();
    clock.advance(3_600_000);
    engine.tick();
  };
  finishPhase();
  expect(engine.getSnapshot().kind).toBe('longBreak');
  const restart = (saved: PersistedEngine) => new TimerEngine(deps, JSON.parse(JSON.stringify(saved)) as PersistedEngine);
  return { engine, clock, finishPhase, restart };
}

describe('goals around the end of a cycle', () => {
  it('the old goals are cleared when the long break ends', () => {
    const { engine, finishPhase } = inLongBreak();
    finishPhase();
    expect(engine.getSnapshot()).toMatchObject({ kind: 'focus', cycleGoal: '', blockGoal: '' });
  });

  it.each([true, false])('goals chosen during the long break are for the next cycle (auto-start %s)', (auto) => {
    const { engine, finishPhase } = inLongBreak(auto);
    engine.setGoals({ cycleGoal: 'New cycle', blockGoal: 'New block' });
    finishPhase();
    expect(engine.getSnapshot()).toMatchObject({ kind: 'focus', cycleGoal: 'New cycle', blockGoal: 'New block' });
  });

  it('they survive skipping the break too', () => {
    const { engine } = inLongBreak();
    engine.setGoals({ blockGoal: 'New block' });
    engine.skip();
    expect(engine.getSnapshot()).toMatchObject({ kind: 'focus', cycleGoal: '', blockGoal: 'New block' });
  });

  it('saving a goal field without changing it does not keep the old goal', () => {
    const { engine, finishPhase } = inLongBreak();
    engine.setGoals({ cycleGoal: 'Old cycle', blockGoal: ' Old block ' });
    finishPhase();
    expect(engine.getSnapshot()).toMatchObject({ cycleGoal: '', blockGoal: '' });
  });

  it('a kept goal is cleared at the end of its own cycle', () => {
    const { engine, finishPhase } = inLongBreak();
    engine.setGoals({ cycleGoal: 'New cycle' });
    finishPhase(); // long break
    finishPhase(); // focus
    finishPhase(); // long break
    expect(engine.getSnapshot().cycleGoal).toBe('');
  });

  it('works the same when the long break ends while the app is closed', () => {
    const old = inLongBreak();
    old.engine.start();
    const savedOld = old.engine.serialize();
    old.clock.advance(3_600_000);
    expect(old.restart(savedOld).getSnapshot()).toMatchObject({ kind: 'focus', cycleGoal: '', blockGoal: '' });

    const next = inLongBreak();
    next.engine.start();
    next.engine.setGoals({ blockGoal: 'New block' });
    const savedNext = next.engine.serialize();
    next.clock.advance(3_600_000);
    expect(next.restart(savedNext).getSnapshot()).toMatchObject({ kind: 'focus', cycleGoal: '', blockGoal: 'New block' });
  });
});
