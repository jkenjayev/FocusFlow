import { sanitizeGoal } from './goals';

/** One line of the to-do checklist. Its text can be used as the cycle goal or the block goal. */
export interface TodoItem {
  id: string;
  /** Same rules as a goal (one line, at most MAX_GOAL_LENGTH), so it can always be used as one. */
  text: string;
  done: boolean;
  createdAt: number;
  /** Last change, epoch ms: the newest version of an item wins when two devices are merged. */
  updatedAt: number;
  /** Tombstone: kept without its text, so another device cannot bring the item back. */
  deleted: boolean;
}

/** The checklist, by item id. Treated as immutable: every function returns a new object. */
export type Todos = Readonly<Record<string, TodoItem>>;

/** Items on the list (open and done). Keeps the whole list inside one Notion cell. */
export const MAX_TODOS = 200;
/** Tombstones kept; the oldest go first. */
export const MAX_TODO_TOMBSTONES = 200;

/** Only real UUIDs: ids are object keys and come from Notion too (so never `__proto__`). */
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type AddTodoResult = { ok: true; todos: Todos } | { ok: false; reason: 'empty' | 'full' | 'duplicate' };

const live = (todos: Todos): TodoItem[] => Object.values(todos).filter((x) => !x.deleted);

/** Still to do, in the order they were added. */
export function openTodos(todos: Todos): TodoItem[] {
  return live(todos).filter((x) => !x.done).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/** Done, most recently ticked first. */
export function doneTodos(todos: Todos): TodoItem[] {
  return live(todos).filter((x) => x.done).sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
}

/** Is this item what the goal says? Items are matched by text, so a goal typed by hand counts too. */
export function isGoal(item: TodoItem, goal: string): boolean {
  return item.text !== '' && item.text.toLowerCase() === sanitizeGoal(goal).toLowerCase();
}

export function addTodo(todos: Todos, id: string, rawText: string, now: number): AddTodoResult {
  const text = sanitizeGoal(rawText);
  if (text === '') return { ok: false, reason: 'empty' };
  if (openTodos(todos).some((x) => isGoal(x, text))) return { ok: false, reason: 'duplicate' };
  if (live(todos).length >= MAX_TODOS) return { ok: false, reason: 'full' };
  return { ok: true, todos: { ...todos, [id]: { id, text, done: false, createdAt: now, updatedAt: now, deleted: false } } };
}

/** Changes a live item. Always newer than the version it replaces, even if this device's clock is behind. */
function change(todos: Todos, id: string, patch: Partial<Pick<TodoItem, 'text' | 'done' | 'deleted'>>, now: number): Todos {
  const cur = todos[id];
  if (!cur || cur.deleted) return todos;
  return { ...todos, [id]: { ...cur, ...patch, updatedAt: Math.max(now, cur.updatedAt + 1) } };
}

export function setTodoDone(todos: Todos, id: string, done: boolean, now: number): Todos {
  return todos[id]?.done === done ? todos : change(todos, id, { done }, now);
}

/** An empty text is ignored: deleting is its own action. */
export function renameTodo(todos: Todos, id: string, rawText: string, now: number): Todos {
  const text = sanitizeGoal(rawText);
  return text === '' || todos[id]?.text === text ? todos : change(todos, id, { text }, now);
}

export function deleteTodo(todos: Todos, id: string, now: number): Todos {
  return pruneTombstones(change(todos, id, { deleted: true, text: '' }, now));
}

export function clearDoneTodos(todos: Todos, now: number): Todos {
  return doneTodos(todos).reduce((acc, x) => deleteTodo(acc, x.id, now), todos);
}

/** Per item, the newest version wins. A tie is settled by content, so every device picks the same one. */
export function mergeTodos(a: Todos, b: Todos): Todos {
  const out: Record<string, TodoItem> = { ...a };
  for (const item of Object.values(b)) {
    const cur = out[item.id];
    if (!cur || item.updatedAt > cur.updatedAt || (item.updatedAt === cur.updatedAt && signature(item) > signature(cur))) out[item.id] = item;
  }
  return pruneTombstones(out);
}

export function sameTodos(a: Todos, b: Todos): boolean {
  if (a === b) return true;
  const ids = Object.keys(a);
  return ids.length === Object.keys(b).length && ids.every((id) => {
    const x = a[id];
    const y = b[id];
    return x !== undefined && y !== undefined && signature(x) === signature(y);
  });
}

/** Keeps only well-formed items of untrusted input (disk, Notion). */
export function sanitizeTodos(input: unknown): Todos {
  const out: Record<string, TodoItem> = {};
  if (typeof input !== 'object' || input === null) return out;
  for (const v of Object.values(input as Record<string, unknown>)) {
    if (typeof v !== 'object' || v === null) continue;
    const o = v as Record<string, unknown>;
    if (typeof o.id !== 'string' || !UUID.test(o.id) || !isTime(o.createdAt) || !isTime(o.updatedAt)) continue;
    const deleted = o.deleted === true;
    const text = deleted ? '' : sanitizeGoal(o.text);
    if (!deleted && text === '') continue;
    out[o.id] = { id: o.id, text, done: o.done === true, createdAt: o.createdAt, updatedAt: o.updatedAt, deleted };
  }
  return out;
}

function isTime(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0;
}

/** The item as text, with a fixed field order: for comparing two versions. */
function signature(x: TodoItem): string {
  return JSON.stringify([x.updatedAt, x.deleted, x.done, x.text, x.createdAt]);
}

function pruneTombstones(todos: Todos): Todos {
  const dead = Object.values(todos).filter((x) => x.deleted);
  if (dead.length <= MAX_TODO_TOMBSTONES) return todos;
  dead.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
  const drop = new Set(dead.slice(MAX_TODO_TOMBSTONES).map((x) => x.id));
  return Object.fromEntries(Object.entries(todos).filter(([id]) => !drop.has(id)));
}
