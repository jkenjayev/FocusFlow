import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { AddTodoOutcome, GoalKind } from '../app/todoList';
import { MAX_GOAL_LENGTH } from '../core/goals';
import { MAX_TODOS, doneTodos, isGoal, openTodos, type TodoItem } from '../core/todos';
import { IconCheck, IconTrash } from './Icons';
import { useApp, useController } from './context';
import { useT } from './useT';

/** The to-do checklist: add, tick, edit and delete items, and make one the cycle or block goal. */
export function TodosView() {
  const c = useController();
  const t = useT();
  const todos = useApp((s) => s.todos);
  const open = useMemo(() => openTodos(todos), [todos]);
  const done = useMemo(() => doneTodos(todos), [todos]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t('todos.title')}</h1>
          <p className="sub">{t('todos.subtitle')}</p>
        </div>
        {open.length > 0 && <span className="chip focus">{t('todos.openCount', { count: open.length })}</span>}
      </div>

      <AddTodo />

      {open.length > 0 ? (
        <ul className="card todo-list" aria-label={t('todos.openAria')}>
          {open.map((x) => <TodoRow key={x.id} item={x} />)}
        </ul>
      ) : (
        <div className="card empty">
          <b>{done.length > 0 ? t('todos.allDoneTitle') : t('todos.emptyTitle')}</b>
          {done.length > 0 ? t('todos.allDoneHint') : t('todos.emptyHint')}
        </div>
      )}

      {done.length > 0 && (
        <section className="card">
          <div className="card-title">
            <h2 id="todos-done">{t('todos.doneCount', { count: done.length })}</h2>
            <button className="btn sm ghost" onClick={c.todos.clearDone}>{t('todos.clearDone')}</button>
          </div>
          <ul className="todo-list" aria-labelledby="todos-done">
            {done.map((x) => <TodoRow key={x.id} item={x} />)}
          </ul>
        </section>
      )}
    </div>
  );
}

function AddTodo() {
  const c = useController();
  const t = useT();
  const [text, setText] = useState('');
  const [outcome, setOutcome] = useState<AddTodoOutcome>('added');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = c.todos.add(text);
    setOutcome(result);
    if (result === 'added') setText('');
  };

  return (
    <form className="todo-add" onSubmit={submit}>
      <input
        className="input" aria-label={t('todos.addLabel')} placeholder={t('todos.addPlaceholder')} maxLength={MAX_GOAL_LENGTH} value={text} enterKeyHint="done"
        onChange={(e) => { setText(e.target.value); setOutcome('added'); }}
      />
      <button className="btn primary" type="submit" disabled={text.trim() === ''}>{t('todos.add')}</button>
      {outcome === 'duplicate' && <p role="alert">{t('todos.duplicate')}</p>}
      {outcome === 'full' && <p role="alert">{t('todos.full', { n: MAX_TODOS })}</p>}
    </form>
  );
}

function TodoRow({ item }: { item: TodoItem }) {
  const c = useController();
  const t = useT();
  const { text, done } = item;
  return (
    <li className={`todo${done ? ' done' : ''}`}>
      <button
        className="todo-check" role="checkbox" aria-checked={done} aria-label={t(done ? 'todos.untick' : 'todos.tick', { text })}
        onClick={() => c.todos.setDone(item.id, !done)}
      >
        {done && <IconCheck width={14} height={14} strokeWidth={3} />}
      </button>
      <TodoText item={item} />
      {!done && <GoalButtons item={item} />}
      <button className="btn sm ghost todo-delete" aria-label={t('todos.delete', { text })} onClick={() => c.todos.remove(item.id)}><IconTrash /></button>
    </li>
  );
}

/** The text; a click turns it into a field. Enter or leaving it saves, Esc cancels. */
function TodoText({ item }: { item: TodoItem }) {
  const c = useController();
  const t = useT();
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null) {
    return <button className="todo-text" aria-label={t('todos.edit', { text: item.text })} onClick={() => setDraft(item.text)}>{item.text}</button>;
  }
  const save = () => {
    c.todos.rename(item.id, draft);
    setDraft(null);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') save();
    if (e.key === 'Escape') setDraft(null);
  };
  return (
    <input
      className="input todo-text" aria-label={t('todos.editField')} autoFocus maxLength={MAX_GOAL_LENGTH} value={draft} enterKeyHint="done"
      onChange={(e) => setDraft(e.target.value)} onBlur={save} onKeyDown={onKey}
    />
  );
}

/** Cycle / Block: pressed while the item is that goal; pressing again clears it. */
function GoalButtons({ item }: { item: TodoItem }) {
  const c = useController();
  const t = useT();
  const cycleGoal = useApp((s) => s.snapshot.cycleGoal);
  const blockGoal = useApp((s) => s.snapshot.blockGoal);
  const onFocus = useApp((s) => s.snapshot.kind === 'focus');
  const button = (kind: GoalKind, goal: string, label: string) => (
    <button aria-pressed={isGoal(item, goal)} onClick={() => c.todos.toggleGoal(item.id, kind)}>{label}</button>
  );
  return (
    <div className="seg todo-goals" role="group" aria-label={t('todos.goalGroup', { text: item.text })}>
      {button('cycle', cycleGoal, t('todos.useCycle'))}
      {button('block', blockGoal, onFocus ? t('todos.useBlock') : t('todos.useNextBlock'))}
    </div>
  );
}
