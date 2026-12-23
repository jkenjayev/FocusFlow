import {
  addTodo,
  clearDoneTodos,
  deleteTodo,
  isGoal,
  renameTodo,
  setTodoDone,
  type AddTodoResult,
  type TodoItem,
  type Todos,
} from '../core/todos';

export type GoalKind = 'cycle' | 'block';
export type AddTodoOutcome = 'added' | Extract<AddTodoResult, { ok: false }>['reason'];

export interface TodoListDeps {
  /** Where the checklist is kept (saved on the device, then synced). */
  read: () => Todos;
  write: (todos: Todos) => void;
  goals: {
    get: () => { cycleGoal: string; blockGoal: string };
    set: (patch: { cycleGoal?: string; blockGoal?: string }) => void;
  };
  now: () => number;
  newId: () => string;
}

/** What the user can do with the checklist, including "make this item the goal". */
export class TodoList {
  constructor(private readonly d: TodoListDeps) {}

  add = (text: string): AddTodoOutcome => {
    const r = addTodo(this.d.read(), this.d.newId(), text, this.d.now());
    if (!r.ok) return r.reason;
    this.d.write(r.todos);
    return 'added';
  };

  /** Ticking an item leaves a goal that uses it alone: the block may still be running. */
  setDone = (id: string, done: boolean): void => this.d.write(setTodoDone(this.d.read(), id, done, this.d.now()));

  /** A goal made from this item gets the new wording too. */
  rename = (id: string, text: string): void => {
    const before = this.find(id);
    this.d.write(renameTodo(this.d.read(), id, text, this.d.now()));
    const after = this.find(id);
    if (!before || !after || before.text === after.text) return;
    const { cycleGoal, blockGoal } = this.d.goals.get();
    if (isGoal(before, cycleGoal)) this.setGoal('cycle', after.text);
    if (isGoal(before, blockGoal)) this.setGoal('block', after.text);
  };

  remove = (id: string): void => this.d.write(deleteTodo(this.d.read(), id, this.d.now()));

  clearDone = (): void => this.d.write(clearDoneTodos(this.d.read(), this.d.now()));

  /** Makes the item the goal of this cycle or block. */
  useAsGoal = (id: string, kind: GoalKind): void => {
    const item = this.find(id);
    if (item) this.setGoal(kind, item.text);
  };

  /** The Cycle / Block buttons: choose the item, or press again to clear the goal. */
  toggleGoal = (id: string, kind: GoalKind): void => {
    const item = this.find(id);
    if (!item) return;
    const { cycleGoal, blockGoal } = this.d.goals.get();
    this.setGoal(kind, isGoal(item, kind === 'cycle' ? cycleGoal : blockGoal) ? '' : item.text);
  };

  private setGoal(kind: GoalKind, text: string): void {
    this.d.goals.set(kind === 'cycle' ? { cycleGoal: text } : { blockGoal: text });
  }

  private find(id: string): TodoItem | null {
    const item = this.d.read()[id];
    return item && !item.deleted ? item : null;
  }
}
