import { describe, expect, it, vi } from 'vitest';
import { addTodo, renameTodo, type Todos } from '../core/todos';
import { MemoryKv } from './kv';
import { LocalStore } from './localStore';

const ID = '00000000-0000-4000-8000-000000000001';
const one = (): Todos => {
  const r = addTodo({}, ID, 'One', 1);
  return r.ok ? r.todos : {};
};

describe('LocalStore: to-do checklist', () => {
  it('is saved, queued for Notion, and there after a restart', async () => {
    const kv = new MemoryKv();
    const s = await LocalStore.open(kv);
    s.setTodos(one());
    await s.flush();
    const again = await LocalStore.open(kv);
    expect(again.snapshot.todos).toEqual(one());
    expect(again.snapshot.todosDirty).toBe(true);
  });

  it('opens a file from before the checklist existed, and one with garbage in it', async () => {
    const kv = new MemoryKv();
    await kv.set('data.json', JSON.stringify({ version: 1 }));
    expect((await LocalStore.open(kv)).snapshot).toMatchObject({ todos: {}, todosDirty: false, notionTodosPageId: null });
    await kv.set('data.json', JSON.stringify({ version: 1, todos: { a: 1, b: { id: 'evil' } } }));
    expect((await LocalStore.open(kv)).snapshot.todos).toEqual({});
  });

  it('tells nobody when nothing changed', async () => {
    const s = await LocalStore.open(new MemoryKv());
    s.setTodos(one());
    s.markTodosPushed('page', s.snapshot.todos);
    const heard = vi.fn();
    s.subscribe(heard);
    s.setTodos(one());
    expect(s.mergeRemoteTodos(one())).toBe(false);
    s.linkTodosPage('page');
    expect(heard).not.toHaveBeenCalled();
    expect(s.snapshot.todosDirty).toBe(false);
  });

  it('an edit made while pushing stays queued', async () => {
    const s = await LocalStore.open(new MemoryKv());
    s.setTodos(one());
    const pushed = s.snapshot.todos;
    s.setTodos(renameTodo(pushed, ID, 'Uno', 5));
    s.markTodosPushed('page', pushed);
    expect(s.snapshot.todosDirty).toBe(true);
  });

  it('a new Notion page gets the whole list again', async () => {
    const s = await LocalStore.open(new MemoryKv());
    s.setTodos(one());
    s.markTodosPushed('page', s.snapshot.todos);
    s.resetSyncLinks();
    expect(s.snapshot).toMatchObject({ todosDirty: true, notionTodosPageId: null });
  });
});
