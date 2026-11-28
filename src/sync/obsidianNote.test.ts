import { describe, expect, it } from 'vitest';
import { record } from '../core/testUtils';
import {
  dailyNote,
  dailyNotePath,
  likesNote,
  likesNotePath,
  parseNote,
  parseSettingsNote,
  recordToNote,
  sessionDay,
  sessionNotePath,
  settingsNote,
  settingsNoteFolder,
  settingsNotePath,
} from './obsidianNote';

const at = (d: number, h: number, m = 0) => new Date(2026, 2, d, h, m).getTime();
const FOLDER = 'FocusFlow';

describe('session note path', () => {
  it('groups by local day and is stable for a record', () => {
    const r = record({ id: '3fa2b1c4-aaaa-bbbb-cccc-111122223333', startedAt: at(15, 10, 5) });
    expect(sessionNotePath(FOLDER, r)).toBe('FocusFlow/Sessions/2026-03-15/1005 Focus 3fa2b1c4.md');
    expect(sessionNotePath(FOLDER, { ...r, completed: false, actualSeconds: 3, deleted: true })).toBe(sessionNotePath(FOLDER, r));
    expect(sessionNotePath(FOLDER, { ...r, kind: 'shortBreak' })).toContain('Short break');
  });

  it('survives unusual ids', () => {
    expect(sessionNotePath(FOLDER, record({ id: '../../x', startedAt: at(1, 9) }))).toMatch(/^FocusFlow\/Sessions\/2026-03-01\/0900 Focus x\.md$/);
    expect(sessionNotePath(FOLDER, record({ id: '', startedAt: at(1, 9) }))).toContain('session');
  });

  it('daily and likes paths', () => {
    expect(dailyNotePath(FOLDER, '2026-03-15')).toBe('FocusFlow/Daily/2026-03-15.md');
    expect(likesNotePath(FOLDER)).toBe('FocusFlow/Liked quotes.md');
  });
});

describe('session note round trip', () => {
  it('keeps every field exactly, including awkward goals', () => {
    const r = record({
      id: 'abc-123', startedAt: at(15, 9), actualSeconds: 877, plannedSeconds: 900, completed: false, deleted: false,
      cycleGoal: 'Focus on grammar: "tenses" & more', blockGoal: 'Dynamic programming — slow, careful #practice',
    });
    const back = parseNote(recordToNote(r, FOLDER))?.record;
    expect(back).toEqual(r);
  });

  it('keeps unicode goals', () => {
    const r = record({ cycleGoal: 'Грамматика', blockGoal: '文法 / Grammatika' });
    expect(parseNote(recordToNote(r, FOLDER))?.record).toEqual(r);
  });

  it('has readable, Dataview-friendly properties', () => {
    const note = recordToNote(record({ id: 'x1', kind: 'shortBreak', completed: false, actualSeconds: 20 }), FOLDER);
    expect(note).toMatch(/^---\nfocusflow: session\n/);
    expect(note).toContain('type: short-break');
    expect(note).toContain('skipped: true');
    expect(note).toContain('  - focusflow/short-break');
    expect(note).toMatch(/\n---\n# Short break/);
  });

  it('a focus block that was interrupted is not "skipped"', () => {
    expect(recordToNote(record({ completed: false }), FOLDER)).toContain('skipped: false');
  });

  it('the body shows goals and links to the daily note', () => {
    const note = recordToNote(record({ startedAt: at(15, 9), cycleGoal: 'Grammar', blockGoal: 'Tenses' }), FOLDER);
    expect(note).toContain('**Cycle goal:** Grammar');
    expect(note).toContain('**Block goal:** Tenses');
    expect(note).toContain('[[FocusFlow/Daily/2026-03-15]]');
    expect(note).toContain('## Notes');
  });

  it("rewriting keeps the user's own notes below the data", () => {
    const r = record({ id: 'keep', blockGoal: 'A' });
    const first = recordToNote(r, FOLDER);
    const edited = `${first}\nMy thoughts: this went well.\n`;
    const parsed = parseNote(edited)!;
    const rewritten = recordToNote({ ...r, deleted: true, updatedAt: r.updatedAt + 5 }, FOLDER, parsed.body);
    expect(rewritten).toContain('My thoughts: this went well.');
    expect(rewritten).toContain('deleted: true');
    expect(parseNote(rewritten)?.record.deleted).toBe(true);
  });
});

describe('parseNote is tolerant of hand edits and strict about validity', () => {
  const base = (extra = '') => `---\nfocusflow: session\nid: "n1"\ntype: focus\nstarted: 2026-03-15T09:00:00.000Z\nended: 2026-03-15T09:25:00.000Z\nplanned_min: 25\nactual_min: 25\ncompleted: true\n${extra}---\nbody\n`;

  it('accepts bare and single-quoted strings, minutes only, CRLF and a BOM', () => {
    expect(parseNote(base('block_goal: Practice sets\ncycle_goal: \'It\'\'s grammar\'\n'))?.record).toMatchObject({ blockGoal: 'Practice sets', cycleGoal: "It's grammar", plannedSeconds: 1500, actualSeconds: 1500 });
    expect(parseNote(`\uFEFF${base().replace(/\n/g, '\r\n')}`)?.record.id).toBe('n1');
  });

  it('hand-set deleted: true is read', () => {
    expect(parseNote(base('deleted: true\n'))?.record.deleted).toBe(true);
  });

  it('falls back to the end time when "updated" is missing', () => {
    expect(parseNote(base())?.record.updatedAt).toBe(Date.parse('2026-03-15T09:25:00.000Z'));
  });

  it.each([
    ['not a note', 'just some text'],
    ['other plugin note', '---\ntitle: hi\n---\nbody'],
    ['wrong marker', '---\nfocusflow: daily\n---\n'],
    ['no id', '---\nfocusflow: session\ntype: focus\nstarted: 2026-03-15T09:00:00Z\nended: 2026-03-15T09:25:00Z\n---\n'],
    ['bad type', base().replace('type: focus', 'type: nap')],
    ['bad date', base().replace('2026-03-15T09:00:00.000Z', 'yesterday')],
    ['unterminated front matter', '---\nfocusflow: session\nid: "x"\n'],
    ['huge id', base().replace('"n1"', `"${'x'.repeat(200)}"`)],
  ])('rejects %s', (_name, text) => {
    expect(parseNote(text)).toBeNull();
  });

  it('sanitises goals from the file', () => {
    expect(parseNote(base(`block_goal: "${'a'.repeat(400)}"\n`))?.record.blockGoal).toHaveLength(120);
  });

  it('ignores indented list items and comments', () => {
    expect(parseNote(base('tags:\n  - a\n# comment\n'))?.record.id).toBe('n1');
  });
});

describe('daily note', () => {
  const day = '2026-03-15';
  const recs = [
    record({ id: 'a', startedAt: at(15, 9), blockGoal: 'Tenses | past', cycleGoal: 'Grammar' }),
    record({ id: 'b', startedAt: at(15, 9, 25), kind: 'shortBreak', actualSeconds: 300 }),
    record({ id: 'c', startedAt: at(15, 10), completed: false, actualSeconds: 600 }),
    record({ id: 'd', startedAt: at(15, 10, 10), kind: 'shortBreak', completed: false, actualSeconds: 0 }),
    record({ id: 'e', startedAt: at(16, 9) }),
    record({ id: 'f', startedAt: at(15, 11), deleted: true }),
  ];

  it('summarises the day and highlights skipped breaks', () => {
    const note = dailyNote(day, recs);
    expect(note).toContain('focus_minutes: 35');
    expect(note).toContain('focus_sessions: 1');
    expect(note).toContain('breaks_taken: 1');
    expect(note).toContain('breaks_skipped: 1');
    expect(note).toContain('⚠ skipped');
    expect(note).toContain('interrupted');
  });

  it('lists only that day, in time order, without deleted sessions, escaping table pipes', () => {
    const note = dailyNote(day, recs);
    expect(note.match(/^\| \d\d:\d\d /gm)).toHaveLength(4);
    expect(note.indexOf('09:00')).toBeLessThan(note.indexOf('10:00'));
    expect(note).toContain('Tenses \\| past');
    expect(sessionDay(recs[4]!)).toBe('2026-03-16');
  });

  it('an empty day is still valid', () => {
    expect(dailyNote('2026-01-01', [])).toContain('focus_minutes: 0');
  });
});

describe('liked quotes note', () => {
  it('lists liked quotes newest first with authors', () => {
    const note = likesNote({ q001: 100, q002: 200, q003: -300 });
    expect(note).toContain('count: 2');
    expect(note.indexOf('— FocusFlow') >= 0 || note.indexOf('— Seneca') >= 0).toBe(true);
    expect(note.indexOf('> We suffer more often')).toBeLessThan(note.indexOf('> It is not that we have a short time'));
  });
  it('says so when there are none', () => {
    expect(likesNote({})).toContain('No liked quotes yet.');
  });
});

describe('settings note', () => {
  it('round-trips the language and its time', () => {
    for (const lang of ['system', 'en', 'ru', 'uz'] as const) {
      const parsed = parseSettingsNote(settingsNote(lang, 1_700_000_000_000));
      expect(parsed).toEqual({ language: lang, updatedAt: 1_700_000_000_000 });
    }
  });

  it('lives in its own folder, away from the session notes', () => {
    expect(settingsNotePath('FocusFlow')).toBe('FocusFlow/Settings/FocusFlow settings.md');
    expect(settingsNoteFolder('Notes/Focus')).toBe('Notes/Focus/Settings');
  });

  it('accepts a hand edit: any case, no time stamp', () => {
    const hand = '---\nfocusflow: settings\nlanguage: RU\n---\n# x\n';
    expect(parseSettingsNote(hand)).toEqual({ language: 'ru', updatedAt: null });
  });

  it('ignores notes that are not ours or have a bad language', () => {
    expect(parseSettingsNote('# just text')).toBeNull();
    expect(parseSettingsNote('---\nfocusflow: session\nlanguage: ru\n---\n')).toBeNull();
    expect(parseSettingsNote('---\nfocusflow: settings\nlanguage: german\n---\n')).toBeNull();
    expect(parseSettingsNote('---\nfocusflow: settings\n---\n')).toBeNull();
    expect(parseSettingsNote('---\nfocusflow: settings\nlanguage: ru\nupdated: not a date\n---\n')).toEqual({ language: 'ru', updatedAt: null });
  });
});
