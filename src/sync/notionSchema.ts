import { sanitizeGoal } from '../core/goals';
import { sanitizeLikes, type QuoteLikes } from '../core/quotes';
import { sanitizeShared } from '../core/settings';
import { sanitizeTodos, type Todos } from '../core/todos';
import { PHASE_LABEL, type SessionRecord, type SharedSettings } from '../core/types';
import type { NotionPage } from './notionApi';

export const SESSIONS_DB_TITLE = 'FocusFlow Sessions';
export const SETTINGS_DB_TITLE = 'FocusFlow Settings';
/** Rows in the settings database: shared settings, liked quotes, the to-do checklist. */
export const SETTINGS_ROW_PREFIX = 'Settings';
export const LIKES_ROW_TITLE = 'Liked quotes';
export const TODOS_ROW_TITLE = 'To-do list';

/** Property names as they appear in Notion (users see these as column headers). */
export const P = {
  name: 'Name',
  sessionId: 'Session ID',
  kind: 'Type',
  started: 'Started',
  planned: 'Planned (min)',
  actual: 'Actual (min)',
  completed: 'Completed',
  device: 'Device',
  deleted: 'Deleted',
  cycleGoal: 'Cycle goal',
  blockGoal: 'Block goal',
  data: 'Data',
} as const;

/** Columns added in a later version: existing databases get them through `goalColumnsPatch`. */
export function goalColumnsPatch() {
  return { properties: { [P.cycleGoal]: { rich_text: {} }, [P.blockGoal]: { rich_text: {} } } };
}

export function sessionsDatabaseBody(parentPageId: string) {
  return {
    parent: { type: 'page_id', page_id: parentPageId },
    icon: { type: 'emoji', emoji: '🍅' },
    title: [{ type: 'text', text: { content: SESSIONS_DB_TITLE } }],
    properties: {
      [P.name]: { title: {} },
      [P.sessionId]: { rich_text: {} },
      [P.kind]: {
        select: {
          options: [
            { name: PHASE_LABEL.focus, color: 'red' },
            { name: PHASE_LABEL.shortBreak, color: 'green' },
            { name: PHASE_LABEL.longBreak, color: 'blue' },
          ],
        },
      },
      [P.started]: { date: {} },
      [P.planned]: { number: { format: 'number' } },
      [P.actual]: { number: { format: 'number' } },
      [P.completed]: { checkbox: {} },
      [P.device]: { rich_text: {} },
      [P.deleted]: { checkbox: {} },
      [P.cycleGoal]: { rich_text: {} },
      [P.blockGoal]: { rich_text: {} },
      [P.data]: { rich_text: {} },
    },
  };
}

export function settingsDatabaseBody(parentPageId: string) {
  return {
    parent: { type: 'page_id', page_id: parentPageId },
    icon: { type: 'emoji', emoji: '⚙️' },
    title: [{ type: 'text', text: { content: SETTINGS_DB_TITLE } }],
    properties: {
      [P.name]: { title: {} },
      [P.data]: { rich_text: {} },
    },
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

const text = (content: string) => [{ type: 'text', text: { content } }];

/** Notion limits one text object to 2000 characters: longer values go in several objects. */
const textChunks = (content: string, size = 1900) => {
  if (content.length <= size) return text(content);
  const parts: string[] = [];
  for (let i = 0; i < content.length; i += size) parts.push(content.slice(i, i + size));
  return parts.map((c) => ({ type: 'text', text: { content: c } }));
};

/** Human readable columns + a JSON `Data` column that is the exact source of truth. */
export function recordToProperties(r: SessionRecord, opts: { goalColumns?: boolean } = {}): Record<string, unknown> {
  const goalColumns = opts.goalColumns ?? true;
  const label = PHASE_LABEL[r.kind];
  const day = new Date(r.startedAt).toISOString().slice(0, 10);
  const outcome = r.completed ? '' : r.kind === 'focus' ? ' · interrupted' : ' · SKIPPED';
  return {
    [P.name]: { title: text(`${label}${outcome}${r.blockGoal ? ` · ${r.blockGoal}` : ''} · ${day}`) },
    [P.sessionId]: { rich_text: text(r.id) },
    [P.kind]: { select: { name: label } },
    [P.started]: { date: { start: new Date(r.startedAt).toISOString(), end: new Date(r.endedAt).toISOString() } },
    [P.planned]: { number: round1(r.plannedSeconds / 60) },
    [P.actual]: { number: round1(r.actualSeconds / 60) },
    [P.completed]: { checkbox: r.completed },
    [P.device]: { rich_text: text(r.deviceId) },
    [P.deleted]: { checkbox: r.deleted },
    ...(goalColumns
      ? { [P.cycleGoal]: { rich_text: text(r.cycleGoal ?? '') }, [P.blockGoal]: { rich_text: text(r.blockGoal ?? '') } }
      : {}),
    [P.data]: { rich_text: text(JSON.stringify(r)) },
  };
}

type Props = Record<string, unknown>;

function richTextOf(props: Props, name: string): string {
  const p = props[name] as { rich_text?: Array<{ plain_text?: string }> } | undefined;
  return (p?.rich_text ?? []).map((t) => t.plain_text ?? '').join('');
}

function checkboxOf(props: Props, name: string): boolean | null {
  const p = props[name] as { checkbox?: boolean } | undefined;
  return typeof p?.checkbox === 'boolean' ? p.checkbox : null;
}

function finite(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n);
}

/** Validates a record from the (untrusted) JSON column. */
function parseRecord(json: string): SessionRecord | null {
  let v: unknown;
  try {
    v = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const kind = o.kind;
  if (kind !== 'focus' && kind !== 'shortBreak' && kind !== 'longBreak') return null;
  if (typeof o.id !== 'string' || o.id.length === 0 || o.id.length > 100) return null;
  if (!finite(o.startedAt) || !finite(o.endedAt) || !finite(o.plannedSeconds) || !finite(o.actualSeconds)) return null;
  return {
    id: o.id,
    kind,
    startedAt: o.startedAt,
    endedAt: o.endedAt,
    plannedSeconds: Math.max(0, o.plannedSeconds),
    actualSeconds: Math.max(0, o.actualSeconds),
    completed: o.completed === true,
    deviceId: typeof o.deviceId === 'string' ? o.deviceId.slice(0, 100) : 'unknown',
    deleted: o.deleted === true,
    updatedAt: finite(o.updatedAt) ? o.updatedAt : o.endedAt,
    ...goalPair(o.cycleGoal, o.blockGoal),
  };
}

function goalPair(cycle: unknown, block: unknown): { cycleGoal?: string; blockGoal?: string } {
  const c = sanitizeGoal(cycle);
  const b = sanitizeGoal(block);
  return { ...(c ? { cycleGoal: c } : {}), ...(b ? { blockGoal: b } : {}) };
}

/**
 * Notion page -> record. Rows without our JSON are ignored (hand-made rows).
 * Ticking "Deleted" by hand in Notion is honoured and wins over the JSON copy.
 */
export function pageToRecord(page: NotionPage): SessionRecord | null {
  if (page.archived) return null;
  const rec = parseRecord(richTextOf(page.properties, P.data));
  if (!rec) return null;
  // Hand edits in Notion (Deleted box, goal columns) win over the JSON copy.
  let out = rec;
  const edited = Date.parse(page.last_edited_time);
  const bump = () => Math.max(rec.updatedAt + 1, Number.isFinite(edited) ? edited : 0);
  const deletedBox = checkboxOf(page.properties, P.deleted);
  if (deletedBox !== null && deletedBox !== rec.deleted) out = { ...out, deleted: deletedBox, updatedAt: bump() };
  for (const [prop, key] of [[P.cycleGoal, 'cycleGoal'], [P.blockGoal, 'blockGoal']] as const) {
    if (!(prop in page.properties)) continue; // column does not exist (older database)
    const cell = sanitizeGoal(richTextOf(page.properties, prop));
    if (cell !== (rec[key] ?? '')) {
      const { [key]: _old, ...rest } = out;
      out = { ...rest, ...(cell ? { [key]: cell } : {}), updatedAt: bump() };
    }
  }
  return out;
}

export interface RemoteSettings {
  shared: SharedSettings;
  updatedAt: number;
}

export function settingsToProperties(profileTitle: string, shared: SharedSettings, updatedAt: number) {
  return {
    [P.name]: { title: text(`Settings · ${profileTitle}`) },
    [P.data]: { rich_text: text(JSON.stringify({ shared, updatedAt })) },
  };
}

export function likesToProperties(likes: QuoteLikes) {
  return {
    [P.name]: { title: text(LIKES_ROW_TITLE) },
    [P.data]: { rich_text: textChunks(JSON.stringify({ likes })) },
  };
}

export function pageToLikes(page: NotionPage): QuoteLikes | null {
  try {
    const v = JSON.parse(richTextOf(page.properties, P.data)) as { likes?: unknown };
    return typeof v === 'object' && v !== null ? sanitizeLikes(v.likes) : null;
  } catch {
    return null;
  }
}

export function todosToProperties(todos: Todos) {
  return {
    [P.name]: { title: text(TODOS_ROW_TITLE) },
    [P.data]: { rich_text: textChunks(JSON.stringify({ todos: Object.values(todos) })) },
  };
}

export function pageToTodos(page: NotionPage): Todos | null {
  try {
    const v = JSON.parse(richTextOf(page.properties, P.data)) as { todos?: unknown };
    return typeof v === 'object' && v !== null ? sanitizeTodos(v.todos) : null;
  } catch {
    return null;
  }
}

export function pageToSettings(page: NotionPage): RemoteSettings | null {
  const raw = richTextOf(page.properties, P.data);
  try {
    const v = JSON.parse(raw) as { shared?: unknown; updatedAt?: unknown };
    if (typeof v !== 'object' || v === null || !finite(v.updatedAt)) return null;
    return { shared: sanitizeShared(v.shared), updatedAt: v.updatedAt };
  } catch {
    return null;
  }
}
