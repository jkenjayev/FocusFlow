import { useMemo } from 'react';
import type { GoalKind } from '../app/todoList';
import { isGoal, openTodos } from '../core/todos';
import { IconCheckSquare } from './Icons';
import { useApp, useController } from './context';
import { useT } from './useT';

/**
 * "From to-do": fills a goal from the checklist. A native select (its own menu on every platform) laid
 * over a small label. Not shown while there is nothing to choose.
 */
export function TodoPicker({ kind }: { kind: GoalKind }) {
  const c = useController();
  const t = useT();
  const todos = useApp((s) => s.todos);
  const goal = useApp((s) => (kind === 'cycle' ? s.snapshot.cycleGoal : s.snapshot.blockGoal));
  const open = useMemo(() => openTodos(todos), [todos]);
  if (open.length === 0) return null;

  return (
    <span className="todo-pick">
      <IconCheckSquare width={14} height={14} /> <span aria-hidden="true">{t('todos.pick')}</span>
      <select
        aria-label={kind === 'cycle' ? t('todos.pickCycleAria') : t('todos.pickBlockAria')}
        value={open.find((x) => isGoal(x, goal))?.id ?? ''}
        onChange={(e) => c.todos.useAsGoal(e.target.value, kind)}
      >
        <option value="" disabled>{t('todos.pick')}</option>
        {open.map((x) => <option key={x.id} value={x.id}>{x.text}</option>)}
      </select>
    </span>
  );
}
