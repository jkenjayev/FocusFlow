import { LANGUAGE_SETTINGS, type LanguageSetting } from '../i18n';
import { sanitizeGoal } from '../core/goals';
import { localDayKey } from '../core/format';
import { likedQuotes, type QuoteLikes } from '../core/quotes';
import { PHASE_LABEL, type PhaseKind, type SessionRecord } from '../core/types';

/** Markdown notes for an Obsidian vault. The YAML front matter is the data; the body is yours to edit. */

const TYPE_TO_KIND: Record<string, PhaseKind> = { focus: 'focus', 'short-break': 'shortBreak', 'long-break': 'longBreak' };
const KIND_TO_TYPE: Record<PhaseKind, string> = { focus: 'focus', shortBreak: 'short-break', longBreak: 'long-break' };

const pad = (n: number) => String(n).padStart(2, '0');

export function sessionDay(r: SessionRecord): string {
  return localDayKey(r.startedAt);
}

/** `<folder>/Sessions/2026-11-27/1000 Focus 3fa2b1c4.md`: stable for a record (start time never changes). */
export function sessionNotePath(folder: string, r: SessionRecord): string {
  const d = new Date(r.startedAt);
  const hhmm = `${pad(d.getHours())}${pad(d.getMinutes())}`;
  const id8 = r.id.replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'session';
  return `${folder}/Sessions/${sessionDay(r)}/${hhmm} ${PHASE_LABEL[r.kind]} ${id8}.md`;
}

export const dailyNotePath = (folder: string, day: string) => `${folder}/Daily/${day}.md`;
export const likesNotePath = (folder: string) => `${folder}/Liked quotes.md`;

// ---- YAML subset ------------------------------------------------------------------------

const q = (s: string) => JSON.stringify(s); // JSON strings are valid YAML double-quoted scalars

function parseScalar(raw: string): string | number | boolean {
  const v = raw.trim();
  if (v.startsWith('"')) {
    try {
      const out: unknown = JSON.parse(v);
      if (typeof out === 'string') return out;
    } catch {
      /* hand-edited and not valid JSON: fall through */
    }
    return v.replace(/^"|"$/g, '');
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replace(/''/g, "'");
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

function frontMatter(text: string): { fields: Record<string, string | number | boolean>; body: string } | null {
  const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(text);
  if (!m) return null;
  const fields: Record<string, string | number | boolean> = {};
  for (const line of (m[1] as string).split(/\r?\n/)) {
    const kv = /^([A-Za-z_][A-Za-z0-9_-]*):[ \t]*(.*)$/.exec(line);
    if (kv) fields[kv[1] as string] = parseScalar(kv[2] as string);
  }
  return { fields, body: m[2] as string };
}

// ---- session notes ----------------------------------------------------------------------

function defaultBody(r: SessionRecord, folder: string): string {
  const d = new Date(r.startedAt);
  const e = new Date(r.endedAt);
  const lines = [`# ${PHASE_LABEL[r.kind]}${r.blockGoal ? ` · ${r.blockGoal}` : ''}`, ''];
  if (r.cycleGoal) lines.push(`**Cycle goal:** ${r.cycleGoal}  `);
  if (r.blockGoal) lines.push(`**Block goal:** ${r.blockGoal}  `);
  lines.push(
    `**When:** ${pad(d.getHours())}:${pad(d.getMinutes())}–${pad(e.getHours())}:${pad(e.getMinutes())} (${Math.round(r.actualSeconds / 60)} of ${Math.round(r.plannedSeconds / 60)} min)  `,
    `**Day:** [[${dailyNotePath(folder, sessionDay(r)).replace(/\.md$/, '')}]]`,
    '',
    '## Notes',
    '',
  );
  return lines.join('\n');
}

/** Builds the note. If the file already exists its body (your notes) is kept; only the data is refreshed. */
export function recordToNote(r: SessionRecord, folder: string, existingBody?: string): string {
  const fm = [
    '---',
    'focusflow: session',
    `id: ${q(r.id)}`,
    `type: ${KIND_TO_TYPE[r.kind]}`,
    `cycle_goal: ${q(r.cycleGoal ?? '')}`,
    `block_goal: ${q(r.blockGoal ?? '')}`,
    `started: ${new Date(r.startedAt).toISOString()}`,
    `ended: ${new Date(r.endedAt).toISOString()}`,
    `planned_seconds: ${Math.round(r.plannedSeconds)}`,
    `actual_seconds: ${Math.round(r.actualSeconds)}`,
    `planned_min: ${Math.round((r.plannedSeconds / 60) * 10) / 10}`,
    `actual_min: ${Math.round((r.actualSeconds / 60) * 10) / 10}`,
    `completed: ${r.completed}`,
    `skipped: ${!r.completed && r.kind !== 'focus'}`,
    `deleted: ${r.deleted}`,
    `device: ${q(r.deviceId)}`,
    `updated: ${Math.round(r.updatedAt)}`,
    'tags:',
    '  - focusflow',
    `  - focusflow/${KIND_TO_TYPE[r.kind]}`,
    '---',
  ].join('\n');
  return `${fm}\n${existingBody ?? defaultBody(r, folder)}`.replace(/\n*$/, '\n');
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export interface ParsedNote {
  record: SessionRecord;
  body: string;
}

/** Reads a session note. Returns null for anything that is not a (valid) FocusFlow session note. */
export function parseNote(text: string): ParsedNote | null {
  const fm = frontMatter(text);
  if (!fm || fm.fields.focusflow !== 'session') return null;
  const f = fm.fields;
  const kind = typeof f.type === 'string' ? TYPE_TO_KIND[f.type] : undefined;
  const id = typeof f.id === 'string' ? f.id : '';
  const started = typeof f.started === 'string' ? Date.parse(f.started) : NaN;
  const ended = typeof f.ended === 'string' ? Date.parse(f.ended) : NaN;
  if (!kind || id.length === 0 || id.length > 100 || !Number.isFinite(started) || !Number.isFinite(ended)) return null;
  const planned = num(f.planned_seconds) ?? (num(f.planned_min) ?? 0) * 60;
  const actual = num(f.actual_seconds) ?? (num(f.actual_min) ?? 0) * 60;
  const cycleGoal = sanitizeGoal(f.cycle_goal);
  const blockGoal = sanitizeGoal(f.block_goal);
  return {
    body: fm.body,
    record: {
      id,
      kind,
      startedAt: started,
      endedAt: ended,
      plannedSeconds: Math.max(0, planned),
      actualSeconds: Math.max(0, actual),
      completed: f.completed === true,
      deviceId: typeof f.device === 'string' ? f.device.slice(0, 100) : 'unknown',
      deleted: f.deleted === true,
      updatedAt: num(f.updated) ?? ended,
      ...(cycleGoal ? { cycleGoal } : {}),
      ...(blockGoal ? { blockGoal } : {}),
    },
  };
}

// ---- generated notes --------------------------------------------------------------------

/** One daily note per day, regenerated from the data (do not edit it by hand). */
export function dailyNote(day: string, records: readonly SessionRecord[]): string {
  const list = records.filter((r) => !r.deleted && sessionDay(r) === day).sort((a, b) => a.startedAt - b.startedAt);
  const focus = list.filter((r) => r.kind === 'focus');
  const focusMin = Math.round(focus.reduce((n, r) => n + r.actualSeconds / 60, 0));
  const taken = list.filter((r) => r.kind !== 'focus' && r.completed).length;
  const skipped = list.filter((r) => r.kind !== 'focus' && !r.completed).length;
  const hhmm = (ms: number) => `${pad(new Date(ms).getHours())}:${pad(new Date(ms).getMinutes())}`;
  const cell = (s: string) => s.replace(/\|/g, '\\|');
  const rows = list.map((r) => {
    const status = r.completed ? 'completed' : r.kind === 'focus' ? 'interrupted' : '⚠ skipped';
    return `| ${hhmm(r.startedAt)} | ${PHASE_LABEL[r.kind]} | ${cell(r.blockGoal ?? '')} | ${cell(r.cycleGoal ?? '')} | ${Math.round(r.actualSeconds / 60)} | ${status} |`;
  });
  return [
    '---',
    'focusflow: daily',
    `date: ${day}`,
    `focus_minutes: ${focusMin}`,
    `focus_sessions: ${focus.filter((r) => r.completed).length}`,
    `breaks_taken: ${taken}`,
    `breaks_skipped: ${skipped}`,
    'tags:',
    '  - focusflow/daily',
    '---',
    `# FocusFlow · ${day}`,
    '',
    '_Generated by FocusFlow. Edit the session notes, not this page._',
    '',
    `**Focus:** ${focusMin} min in ${focus.filter((r) => r.completed).length} completed blocks · **Breaks:** ${taken} taken${skipped ? `, ⚠ ${skipped} skipped` : ''}`,
    '',
    '| Time | Type | Block goal | Cycle goal | Min | Status |',
    '| --- | --- | --- | --- | ---: | --- |',
    ...rows,
    '',
  ].join('\n');
}

export function likesNote(likes: QuoteLikes): string {
  const quotes = likedQuotes(likes);
  return [
    '---',
    'focusflow: liked-quotes',
    `count: ${quotes.length}`,
    'tags:',
    '  - focusflow/quotes',
    '---',
    '# Liked quotes',
    '',
    '_Generated by FocusFlow. Like or un-like quotes in the app._',
    '',
    ...(quotes.length === 0 ? ['No liked quotes yet.', ''] : quotes.flatMap((x) => [`> ${x.text}`, `> — ${x.author ?? 'FocusFlow'}`, ''])),
  ].join('\n');
}

// ---- settings note ----------------------------------------------------------------------
// A tiny note that carries the app language between devices (and lets you change it from Obsidian).
// It lives in its own folder so its file time can be read without listing every session note.

export const settingsNoteFolder = (folder: string) => `${folder}/Settings`;
export const settingsNotePath = (folder: string) => `${settingsNoteFolder(folder)}/FocusFlow settings.md`;

export function settingsNote(language: LanguageSetting, updatedAt: number): string {
  return [
    '---',
    'focusflow: settings',
    `language: ${language}`,
    `updated: ${new Date(updatedAt).toISOString()}`,
    'tags:',
    '  - focusflow/settings',
    '---',
    '# FocusFlow settings',
    '',
    '_Change `language` to `system`, `en`, `ru` or `uz` (Oʻzbekcha); the app picks it up on its next sync._',
    '',
  ].join('\n');
}

export interface ParsedSettingsNote {
  language: LanguageSetting;
  /** The `updated:` stamp, or null when it is missing or unreadable (a hand-made note). */
  updatedAt: number | null;
}

export function parseSettingsNote(text: string): ParsedSettingsNote | null {
  const fm = frontMatter(text);
  if (!fm || fm.fields.focusflow !== 'settings') return null;
  const raw = typeof fm.fields.language === 'string' ? fm.fields.language.trim().toLowerCase() : '';
  if (!(LANGUAGE_SETTINGS as readonly string[]).includes(raw)) return null;
  const stamp = typeof fm.fields.updated === 'string' ? Date.parse(fm.fields.updated) : NaN;
  return { language: raw as LanguageSetting, updatedAt: Number.isFinite(stamp) ? stamp : null };
}
