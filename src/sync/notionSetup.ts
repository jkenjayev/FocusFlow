import type { NotionApi, NotionBlock } from './notionApi';
import { SESSIONS_DB_TITLE, SETTINGS_DB_TITLE, sessionsDatabaseBody, settingsDatabaseBody } from './notionSchema';

export interface DatabaseIds {
  sessionsDbId: string;
  settingsDbId: string;
}

async function findChildDatabases(api: NotionApi, pageId: string): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  let cursor: string | undefined;
  do {
    const res = await api.listChildren(pageId, cursor);
    for (const b of res.results as NotionBlock[]) {
      if (b.type === 'child_database' && b.child_database && !found.has(b.child_database.title)) {
        found.set(b.child_database.title, b.id);
      }
    }
    cursor = res.has_more && res.next_cursor ? res.next_cursor : undefined;
  } while (cursor);
  return found;
}

/**
 * Connects to a Notion page: verifies the integration can see it, then re-uses the
 * FocusFlow databases already under it (second device) or creates them (first device).
 */
export async function ensureDatabases(api: NotionApi, pageId: string): Promise<DatabaseIds> {
  await api.getPage(pageId); // 404 here == page not shared with the integration
  const existing = await findChildDatabases(api, pageId);

  const sessionsDbId =
    existing.get(SESSIONS_DB_TITLE) ?? (await api.createDatabase(sessionsDatabaseBody(pageId))).id;
  const settingsDbId =
    existing.get(SETTINGS_DB_TITLE) ?? (await api.createDatabase(settingsDatabaseBody(pageId))).id;

  return { sessionsDbId, settingsDbId };
}
