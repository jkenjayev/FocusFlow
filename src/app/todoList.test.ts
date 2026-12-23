import { beforeEach, describe, expect, it } from 'vitest';
import { doneTodos, openTodos, type Todos } from '../core/todos';
import { TodoList } from './todoList';

describe('TodoList', () => {
  let todos: Todos;
  let goals: { cycleGoal: string; blockGoal: string };
  let list: TodoList;
  const id = (text: string) => Object.values(todos).find((x) => x.text === text)!.id;

  beforeEach(() => {
    todos = {};
    goals = { cycleGoal: '', blockGoal: '' };
    let now = 0;
    list = new TodoList({
      read: () => todos,
      write: (t) => { todos = t; },
      goals: { get: () => goals, set: (patch) => { goals = { ...goals, ...patch }; } },
      now: () => (now += 1),
      newId: () => crypto.randomUUID(),
    });
    list.add('Grammar');
    list.add('Tenses');
  });

  it('says why an item was not added', () => {
    expect(list.add('')).toBe('empty');
    expect(list.add('grammar')).toBe('duplicate');
    expect(list.add('New')).toBe('added');
  });

  it('makes one item the cycle goal and another the block goal', () => {
    list.toggleGoal(id('Grammar'), 'cycle');
    list.toggleGoal(id('Tenses'), 'block');
    expect(goals).toEqual({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
  });

  it('pressing the button again clears that goal only', () => {
    list.toggleGoal(id('Grammar'), 'cycle');
    list.toggleGoal(id('Grammar'), 'block');
    list.toggleGoal(id('Grammar'), 'cycle');
    expect(goals).toEqual({ cycleGoal: '', blockGoal: 'Grammar' });
  });

  it('the picker sets a goal and never clears it', () => {
    list.useAsGoal(id('Grammar'), 'block');
    list.useAsGoal(id('Grammar'), 'block');
    expect(goals.blockGoal).toBe('Grammar');
  });

  it('ticking or deleting an item leaves the running goal alone', () => {
    const g = id('Grammar');
    list.useAsGoal(g, 'block');
    list.setDone(g, true);
    expect(doneTodos(todos)).toHaveLength(1);
    list.remove(g);
    expect(goals.blockGoal).toBe('Grammar');
  });

  it('renaming an item renames the goal made from it, not a different one', () => {
    list.useAsGoal(id('Grammar'), 'block');
    goals.cycleGoal = 'Typed by hand';
    list.rename(id('Grammar'), 'Grammar, unit 2');
    expect(goals).toEqual({ cycleGoal: 'Typed by hand', blockGoal: 'Grammar, unit 2' });
  });

  it('clears done items, and ignores ids that are unknown or deleted', () => {
    const g = id('Grammar');
    list.setDone(g, true);
    list.clearDone();
    list.useAsGoal(g, 'block');
    list.toggleGoal('nope', 'cycle');
    list.rename('nope', 'x');
    expect(goals).toEqual({ cycleGoal: '', blockGoal: '' });
    expect(openTodos(todos).map((x) => x.text)).toEqual(['Tenses']);
  });
});
