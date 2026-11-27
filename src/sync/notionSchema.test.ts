import { describe, expect, it } from 'vitest';
import { record } from '../core/testUtils';
import { DEFAULT_SHARED } from '../core/settings';
import { P, pageToRecord, pageToSettings, recordToProperties, sessionsDatabaseBody, settingsToProperties } from './notionSchema';
import type { NotionPage } from './notionApi';

/** Shape what Notion returns: plain_text is added server side. */
function asPage(props: Record<string, any>, extra: Partial<NotionPage> = {}): NotionPage {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(props)) {
    const c = { ...v };
    for (const key of ['title', 'rich_text']) {
      if (Array.isArray(v[key])) c[key] = v[key].map((t: any) => ({ plain_text: t.text.content }));
    }
    out[k] = c;
  }
  return { id: 'pg', last_edited_time: '2026-01-05T09:00:00.000Z', properties: out, ...extra };
}

describe('session mapping', () => {
  it('round-trips a record exactly through Notion properties', () => {
    const r = record({ kind: 'longBreak', actualSeconds: 877, plannedSeconds: 900, completed: false });
    expect(pageToRecord(asPage(recordToProperties(r)))).toEqual(r);
  });

  it('writes human friendly columns', () => {
    const p = recordToProperties(record({ actualSeconds: 1500 })) as Record<string, any>;
    expect(p[P.kind]).toEqual({ select: { name: 'Focus' } });
    expect(p[P.actual]).toEqual({ number: 25 });
    expect(p[P.completed]).toEqual({ checkbox: true });
    expect(p[P.started].date.start).toMatch(/^2026-01-05T/);
  });

  it('ignores rows without valid JSON (hand-made rows) and archived rows', () => {
    expect(pageToRecord(asPage({ [P.data]: { rich_text: [{ type: 'text', text: { content: 'not json' } }] } }))).toBeNull();
    expect(pageToRecord(asPage({}))).toBeNull();
    expect(pageToRecord(asPage(recordToProperties(record()), { archived: true }))).toBeNull();
  });

  it('rejects structurally invalid JSON from the untrusted column', () => {
    const bad = (obj: unknown) =>
      pageToRecord(asPage({ [P.data]: { rich_text: [{ type: 'text', text: { content: JSON.stringify(obj) } }] } }));
    expect(bad({ id: 'x', kind: 'nap', startedAt: 1, endedAt: 2, plannedSeconds: 1, actualSeconds: 1 })).toBeNull();
    expect(bad({ id: '', kind: 'focus', startedAt: 1, endedAt: 2, plannedSeconds: 1, actualSeconds: 1 })).toBeNull();
    expect(bad({ id: 'x', kind: 'focus', startedAt: 'a', endedAt: 2, plannedSeconds: 1, actualSeconds: 1 })).toBeNull();
    expect(bad([1, 2])).toBeNull();
    expect(bad(null)).toBeNull();
  });

  it('honours the Deleted checkbox ticked by hand in Notion', () => {
    const r = record({ updatedAt: 1000 });
    const props = { ...recordToProperties(r), [P.deleted]: { checkbox: true } };
    const got = pageToRecord(asPage(props));
    expect(got?.deleted).toBe(true);
    expect(got!.updatedAt).toBeGreaterThan(r.updatedAt);
  });

  it('declares every property the mapper writes', () => {
    const declared = Object.keys(sessionsDatabaseBody('p').properties);
    expect(Object.keys(recordToProperties(record())).sort()).toEqual(declared.sort());
  });
});

describe('goals in Notion', () => {
  const withGoals = () => record({ cycleGoal: 'Focus on grammar', blockGoal: 'Dynamic programming: slow practice' });

  it('round-trips both goals exactly', () => {
    const r = withGoals();
    expect(pageToRecord(asPage(recordToProperties(r)))).toEqual(r);
  });

  it('writes readable goal columns and puts the block goal in the row title', () => {
    const p = recordToProperties(withGoals()) as Record<string, any>;
    expect(p[P.cycleGoal].rich_text[0].text.content).toBe('Focus on grammar');
    expect(p[P.blockGoal].rich_text[0].text.content).toBe('Dynamic programming: slow practice');
    expect(p[P.name].title[0].text.content).toContain('Dynamic programming: slow practice');
  });

  it('can write without the goal columns (older database); goals still travel in the JSON column', () => {
    const r = withGoals();
    const p = recordToProperties(r, { goalColumns: false });
    expect(p).not.toHaveProperty(P.cycleGoal);
    expect(p).not.toHaveProperty(P.blockGoal);
    expect(pageToRecord(asPage(p))).toEqual(r);
  });

  it('adopts a goal edited by hand in Notion, and a cleared one', () => {
    const r = withGoals();
    const props = recordToProperties(r) as Record<string, any>;
    props[P.blockGoal] = { rich_text: [{ type: 'text', text: { content: 'Graph problems' } }] };
    props[P.cycleGoal] = { rich_text: [] };
    const got = pageToRecord(asPage(props));
    expect(got).toMatchObject({ blockGoal: 'Graph problems' });
    expect(got).not.toHaveProperty('cycleGoal');
    expect(got!.updatedAt).toBeGreaterThan(r.updatedAt);
  });

  it('ignores missing goal columns instead of wiping the goals', () => {
    const r = withGoals();
    const props = recordToProperties(r, { goalColumns: false });
    expect(pageToRecord(asPage(props))).toMatchObject({ cycleGoal: 'Focus on grammar', blockGoal: 'Dynamic programming: slow practice' });
  });

  it('sanitises goals coming from the untrusted JSON column', () => {
    const json = JSON.stringify({ ...record(), blockGoal: 'a'.repeat(500), cycleGoal: 42 });
    const got = pageToRecord(asPage({ [P.data]: { rich_text: [{ type: 'text', text: { content: json } }] } }));
    expect(got?.blockGoal).toHaveLength(120);
    expect(got).not.toHaveProperty('cycleGoal');
  });
});

describe('settings mapping', () => {
  it('round-trips shared settings', () => {
    const shared = { ...DEFAULT_SHARED, focusMinutes: 50 };
    const page = asPage(settingsToProperties('Alex', shared, 1234));
    expect(pageToSettings(page)).toEqual({ shared, updatedAt: 1234 });
  });

  it('sanitises tampered settings', () => {
    const props = {
      [P.data]: { rich_text: [{ type: 'text', text: { content: JSON.stringify({ shared: { focusMinutes: 99999 }, updatedAt: 5 }) } }] },
    };
    expect(pageToSettings(asPage(props))?.shared.focusMinutes).toBe(180);
  });

  it('returns null for unreadable settings', () => {
    expect(pageToSettings(asPage({}))).toBeNull();
  });
});
