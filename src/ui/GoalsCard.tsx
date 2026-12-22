import { useEffect, useState } from 'react';
import { MAX_GOAL_LENGTH } from '../core/goals';
import { TodoPicker } from './TodoPicker';
import { useApp, useController } from './context';
import { useT } from './useT';

/** Two optional titles: what the whole cycle is about, and what this block is for. */
export function GoalsCard() {
  const c = useController();
  const t = useT();
  const snap = useApp((s) => s.snapshot);
  const [cycle, setCycle] = useState(snap.cycleGoal);
  const [block, setBlock] = useState(snap.blockGoal);
  useEffect(() => setCycle(snap.cycleGoal), [snap.cycleGoal]);
  useEffect(() => setBlock(snap.blockGoal), [snap.blockGoal]);

  const commit = (patch: { cycleGoal?: string; blockGoal?: string }) => c.setGoals(patch);
  const enter = (e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && (e.target as HTMLInputElement).blur();
  const onFocus = snap.kind === 'focus';

  return (
    <section className="card goals" aria-label={t('shell.goals.aria')}>
      <div className="goal-field">
        <label className="field">{t('shell.goals.cycleLabel')}
          <input
            className="input" placeholder={t('shell.goals.cyclePlaceholder')} maxLength={MAX_GOAL_LENGTH} value={cycle}
            onChange={(e) => setCycle(e.target.value)} onBlur={() => commit({ cycleGoal: cycle })} onKeyDown={enter}
          />
          <span className="hint">{t('shell.goals.cycleHint')}</span>
        </label>
        <TodoPicker kind="cycle" />
      </div>
      <div className="goal-field">
        <label className="field">{onFocus ? t('shell.goals.blockLabel') : t('shell.goals.nextBlockLabel')}
          <input
            className="input" placeholder={t('shell.goals.blockPlaceholder')} maxLength={MAX_GOAL_LENGTH} value={block}
            onChange={(e) => setBlock(e.target.value)} onBlur={() => commit({ blockGoal: block })} onKeyDown={enter}
          />
          <span className="hint">{onFocus ? t('shell.goals.blockHintFocus') : t('shell.goals.blockHintBreak')}</span>
        </label>
        <TodoPicker kind="block" />
      </div>
    </section>
  );
}
