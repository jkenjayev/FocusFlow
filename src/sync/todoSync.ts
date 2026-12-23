import type { Profile } from '../core/types';
import type { LocalStore } from '../storage/localStore';
import type { NotionApi, NotionPage } from './notionApi';
import { P, TODOS_ROW_TITLE, pageToTodos, todosToProperties } from './notionSchema';

/** The to-do checklist in Notion: one row of the settings database, merged item by item. */
export class TodoSync {
  constructor(
    private readonly api: NotionApi,
    private readonly store: LocalStore,
  ) {}

  /** Returns how many rows brought something new (0 or 1). */
  async pull(profile: Profile): Promise<number> {
    const page = await this.findRow(profile.settingsDbId);
    // No row (never made, or deleted in Notion): the next push makes one.
    this.store.linkTodosPage(page?.id ?? null);
    const remote = page ? pageToTodos(page) : null;
    return remote && this.store.mergeRemoteTodos(remote) ? 1 : 0;
  }

  async push(profile: Profile): Promise<number> {
    const { todos, todosDirty, notionTodosPageId } = this.store.snapshot;
    if (!todosDirty) return 0;
    const properties = todosToProperties(todos);
    const saved = notionTodosPageId
      ? await this.api.updatePage(notionTodosPageId, { properties: { [P.data]: properties[P.data] } })
      : await this.api.createPage({ parent: { database_id: profile.settingsDbId }, properties });
    this.store.markTodosPushed(saved.id, todos);
    return 1;
  }

  /** The oldest one, so two devices that each made a row settle on the same row. */
  private async findRow(dbId: string): Promise<NotionPage | undefined> {
    const res = await this.api.queryDatabase(dbId, {
      page_size: 1,
      filter: { property: P.name, title: { equals: TODOS_ROW_TITLE } },
      sorts: [{ timestamp: 'created_time', direction: 'ascending' }],
    });
    return res.results[0];
  }
}
