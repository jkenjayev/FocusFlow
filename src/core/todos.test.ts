import { describe, expect, it } from 'vitest';
import { MAX_GOAL_LENGTH } from './goals';
import {
  MAX_TODOS, MAX_TODO_TOMBSTONES, addTodo, clearDoneTodos, deleteTodo, doneTodos, isGoal, mergeTodos, openTodos,
  renameTodo, sameTodos, sanitizeTodos, setTodoDone, type TodoItem, type Todos,
} from './todos';

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const A = uid(1);
const B = uid(2);

function add(todos: Todos, id: string, text: string, now: number): Todos {
  const r = addTodo(todos, id, text, now);
  if (!r.ok) throw new Error(r.reason);
  return r.todos;
}
const item = (n: number, over: Partial<TodoItem> = {}): TodoItem => ({ id: uid(n), text: `Item ${n}`, done: false, createdAt: n, updatedAt: n, deleted: false, ...over });
const listOf = (...items: TodoItem[]): Todos => Object.fromEntries(items.map((x) => [x.id, x]));

describe('to-do checklist', () => {
  it('adds items in order, as one clean line no longer than a goal', () => {
    let t = add({}, B, '  Read\n chapter 3 ', 10);
    t = add(t, A, 'x'.repeat(500), 20);
    expect(openTodos(t).map((x) => x.text)).toEqual(['Read chapter 3', 'x'.repeat(MAX_GOAL_LENGTH)]);
  });

  it('refuses empty text, an item already on the list, and more than the limit', () => {
    const t = add({}, A, 'Grammar', 1);
    expect(addTodo(t, B, ' \n ', 2)).toEqual({ ok: false, reason: 'empty' });
    expect(addTodo(t, B, 'grammar', 2)).toEqual({ ok: false, reason: 'duplicate' });
    const full = listOf(...Array.from({ length: MAX_TODOS }, (_, i) => item(i + 1)));
    expect(addTodo(full, uid(999), 'One more', 2)).toEqual({ ok: false, reason: 'full' });
    expect(addTodo(deleteTodo(full, A, 5), uid(999), 'One more', 6).ok).toBe(true);
  });

  it('a finished item can be added again', () => {
    const t = setTodoDone(add({}, A, 'Grammar', 1), A, true, 2);
    expect(addTodo(t, B, 'Grammar', 3).ok).toBe(true);
  });

  it('ticking moves an item to done (newest first) and back', () => {
    let t = add(add({}, A, 'One', 1), B, 'Two', 2);
    t = setTodoDone(setTodoDone(t, A, true, 10), B, true, 20);
    expect(openTodos(t)).toEqual([]);
    expect(doneTodos(t).map((x) => x.text)).toEqual(['Two', 'One']);
    expect(openTodos(setTodoDone(t, A, false, 30)).map((x) => x.text)).toEqual(['One']);
  });

  it('a change that changes nothing returns the same list', () => {
    const t = add({}, A, 'One', 1);
    expect(setTodoDone(t, A, false, 5)).toBe(t);
    expect(renameTodo(t, A, 'One', 5)).toBe(t);
    expect(renameTodo(t, A, '   ', 5)).toBe(t);
    expect(renameTodo(t, B, 'Nobody', 5)).toBe(t);
    expect(deleteTodo(t, B, 5)).toBe(t);
  });

  it('a change is newer than the version it replaces, even with a slow clock', () => {
    const t = add({}, A, 'One', 1000);
    expect(renameTodo(t, A, 'Uno', 10)[A]).toMatchObject({ text: 'Uno', updatedAt: 1001 });
  });

  it('deleting leaves a tombstone without the text, and it cannot be changed again', () => {
    const t = deleteTodo(add({}, A, 'Private', 1), A, 2);
    expect(t[A]).toMatchObject({ deleted: true, text: '' });
    expect(setTodoDone(t, A, true, 3)).toBe(t);
    expect(openTodos(t)).toEqual([]);
  });

  it('clears only the done items', () => {
    const t = clearDoneTodos(setTodoDone(add(add({}, A, 'One', 1), B, 'Two', 2), A, true, 3), 4);
    expect(doneTodos(t)).toEqual([]);
    expect(openTodos(t).map((x) => x.text)).toEqual(['Two']);
  });

  it('knows whether an item is the current goal, and an empty goal is never one', () => {
    expect(isGoal(item(1, { text: 'Grammar' }), ' grammar ')).toBe(true);
    expect(isGoal(item(1, { text: 'Grammar' }), 'Vocabulary')).toBe(false);
    expect(isGoal(item(1, { text: '', deleted: true }), '')).toBe(false);
  });

  describe('merging two devices', () => {
    it('keeps items from both, and the newest version of each', () => {
      const base = add({}, A, 'One', 1);
      const phone = add(base, B, 'Two', 5);
      const mac = setTodoDone(base, A, true, 9);
      const merged = mergeTodos(phone, mac);
      expect(merged[A]?.done).toBe(true);
      expect(merged[B]?.text).toBe('Two');
      expect(sameTodos(merged, mergeTodos(mac, phone))).toBe(true);
    });

    it('a deletion beats an older copy; a later edit beats an older deletion', () => {
      const base = add({}, A, 'One', 1);
      expect(openTodos(mergeTodos(base, deleteTodo(base, A, 5)))).toEqual([]);
      expect(openTodos(mergeTodos(deleteTodo(base, A, 5), renameTodo(base, A, 'Uno', 9))).map((x) => x.text)).toEqual(['Uno']);
    });

    it('settles a tie the same way on both sides', () => {
      const x = listOf(item(1, { text: 'Left', updatedAt: 7 }));
      const y = listOf(item(1, { text: 'Right', updatedAt: 7 }));
      expect(mergeTodos(x, y)).toEqual(mergeTodos(y, x));
    });

    it('keeps a bounded number of tombstones, dropping the oldest and no live item', () => {
      const dead = Array.from({ length: MAX_TODO_TOMBSTONES + 5 }, (_, i) => item(i + 1, { deleted: true, text: '' }));
      const merged = mergeTodos(listOf(...dead), listOf(item(900, { updatedAt: 0 })));
      expect(Object.values(merged).filter((x) => x.deleted)).toHaveLength(MAX_TODO_TOMBSTONES);
      expect(merged[uid(1)]).toBeUndefined();
      expect(merged[uid(900)]).toBeDefined();
    });
  });

  describe('untrusted input', () => {
    it.each([null, 'x', 5, undefined])('%s gives an empty list', (v) => expect(sanitizeTodos(v)).toEqual({}));

    it('drops malformed items and cleans the rest', () => {
      const good = { id: A, text: ' a\u0000b ', done: 'yes', createdAt: 1, updatedAt: 2, extra: 1 };
      const bad = [
        null, 'x', { ...good, id: '__proto__' }, { ...good, id: 'constructor' }, { ...good, id: B, text: '' },
        { ...good, id: B, updatedAt: 'now' }, { ...good, id: B, createdAt: Infinity }, { ...good, id: B, updatedAt: -1 },
      ];
      expect(sanitizeTodos([good, ...bad])).toEqual({ [A]: { id: A, text: 'a b', done: false, createdAt: 1, updatedAt: 2, deleted: false } });
    });
  });
});
