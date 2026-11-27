import { useEffect, useState } from 'react';
import { MAX_GOAL_LENGTH } from '../core/goals';
import { useApp, useController } from './context';

/** Two optional titles: what the whole cycle is about, and what this block is for. */
export function GoalsCard() {
  const c = useController();
  const snap = useApp((s) => s.snapshot);
  const [cycle, setCycle] = useState(snap.cycleGoal);
  const [block, setBlock] = useState(snap.blockGoal);
  useEffect(() => setCycle(snap.cycleGoal), [snap.cycleGoal]);
  useEffect(() => setBlock(snap.blockGoal), [snap.blockGoal]);

  const commit = (patch: { cycleGoal?: string; blockGoal?: string }) => c.setGoals(patch);
  const enter = (e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && (e.target as HTMLInputElement).blur();
  const onFocus = snap.kind === 'focus';

  return (
    <section className="card goals" aria-label="Goals">
      <label className="field">Cycle goal
        <input
          className="input" placeholder="e.g. Focus on grammar" maxLength={MAX_GOAL_LENGTH} value={cycle}
          onChange={(e) => setCycle(e.target.value)} onBlur={() => commit({ cycleGoal: cycle })} onKeyDown={enter}
        />
        <span className="hint">What the whole cycle is about. Cleared when the cycle ends.</span>
      </label>
      <label className="field">{onFocus ? 'Block goal' : 'Next block goal'}
        <input
          className="input" placeholder="e.g. Dynamic programming: slow practice" maxLength={MAX_GOAL_LENGTH} value={block}
          onChange={(e) => setBlock(e.target.value)} onBlur={() => commit({ blockGoal: block })} onKeyDown={enter}
        />
        <span className="hint">{onFocus ? 'Saved with this focus block.' : 'Prefilled from the last block: change it, or just start.'}</span>
      </label>
    </section>
  );
}
