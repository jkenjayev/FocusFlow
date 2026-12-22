import { useState } from 'react';
import { formatMinutes, localDayKey } from '../../core/format';
import { isGoal, openTodos } from '../../core/todos';
import type { SessionRecord } from '../../core/types';
import { IconCheck } from '../Icons';
import { TodoPicker } from '../TodoPicker';
import { useApp, useController } from '../context';
import { useLang, useT } from '../useT';
import { GoalField } from './GoalField';
import { Pips } from './Pips';
import { Sheet } from './Sheet';
import { haptic } from './haptic';

/** What a finished block shows: what you did, how the day stands, tick the to-do, choose what is next. */
export function BlockSummary({ block }: { block: SessionRecord }) {
  const c = useController();
  const t = useT();
  const lang = useLang();
  const records = useApp((s) => s.records);
  const target = useApp((s) => s.settings.dailyGoalSessions);
  const snap = useApp((s) => s.snapshot);
  const todos = useApp((s) => s.todos);
  // The to-do this block was about, kept after it is ticked so the tick can be taken back.
  const [todoId] = useState(() => openTodos(todos).find((x) => isGoal(x, block.blockGoal ?? '') || isGoal(x, block.cycleGoal ?? ''))?.id);
  const todo = todoId ? todos[todoId] : undefined;

  /** Done means it is not what comes next: the next block's goal is free again. Taking the tick back restores it. */
  const tick = () => {
    if (!todo) return;
    haptic(14);
    c.todos.setDone(todo.id, !todo.done);
    if (!todo.done && isGoal(todo, snap.blockGoal)) c.setGoals({ blockGoal: '' });
    if (todo.done && snap.blockGoal === '' && isGoal(todo, block.blockGoal ?? '')) c.setGoals({ blockGoal: todo.text });
  };

  const day = localDayKey(block.startedAt);
  const done = records.filter((r) => !r.deleted && r.kind === 'focus' && r.completed && localDayKey(r.startedAt) === day).length;
  const time = formatMinutes(block.actualSeconds / 60, lang);
  const goal = block.blockGoal || block.cycleGoal;
  const breakWaits = snap.kind !== 'focus' && snap.status === 'idle';

  return (
    <Sheet title={goal ? t('phone.done.title', { time, goal }) : t('phone.done.titlePlain', { time })} onClose={c.closeSummary}>
      <div className="done-day">
        <Pips done={done} total={target} fresh />
        <p>{done >= target ? t('phone.done.reached') : t('phone.done.today', { done, goal: target })}</p>
      </div>

      {todo && !todo.deleted && (
        <button className="done-tick" role="checkbox" aria-checked={todo.done} onClick={tick}>
          <span className="todo-check" aria-hidden="true" data-on={todo.done || undefined}>{todo.done && <IconCheck width={14} height={14} strokeWidth={3} />}</span>
          <span>{t('phone.done.tick', { text: todo.text })}</span>
        </button>
      )}

      <div className="done-next">
        <span aria-hidden="true">{t('phone.done.next')}</span>
        <TodoPicker kind="block" />
        <GoalField className="m-intent" label={t('phone.done.next')} placeholder={t('shell.mfocus.intentNext')} value={snap.blockGoal} onCommit={(v) => c.setGoals({ blockGoal: v })} />
      </div>

      <button className="m-go" onClick={() => { haptic(); if (breakWaits) c.start(); c.closeSummary(); }}>
        {snap.kind === 'focus' ? t('phone.done.close') : breakWaits ? t('shell.focus.startBreak') : t('phone.done.takeBreak')}
      </button>
    </Sheet>
  );
}
