import { describe, expect, it } from 'vitest';
import { notionPageLink, parseNotionPageId } from './notionUrl';

const ID = '1429989fe8ac4effbc8f57f56486db54';
const UUID = '1429989f-e8ac-4eff-bc8f-57f56486db54';

describe('regression: the current Notion share-link format', () => {
  it('app.notion.com/p/<workspace>/<Title>-<id>?source=copy_link', () => {
    expect(parseNotionPageId('https://app.notion.com/p/workspace/FocusFlow-Statistics-0123456789abcdef0123456789abcdef?source=copy_link')).toBe(
      '01234567-89ab-cdef-0123-456789abcdef',
    );
  });
});

describe('parseNotionPageId', () => {
  it.each([
    [`https://www.notion.so/My-Focus-Page-${ID}`],
    [`https://www.notion.so/workspace/My-Focus-Page-${ID}?pvs=4`],
    [`https://notion.so/${ID}`],
    [`https://www.notion.so/${ID}#section`],
    [`https://team.notion.site/Focus-${ID}`],
    [ID],
    [UUID],
    [`  https://www.notion.so/Page-${ID}  `],
    // current share links: app.notion.com/p/<workspace>/<Title>-<id>?source=...
    [`https://app.notion.com/p/someone/FocusFlow-Statistics-${ID}?source=copy_link`],
    [`https://www.notion.com/${ID}`],
    [`https://notion.com/Page-${ID}#top`],
    [`https://www.notion.so/Page-${ID.toUpperCase()}`],
  ])('extracts the id from %s', (input) => {
    expect(parseNotionPageId(input)).toBe(UUID);
  });

  it('reads ?p= from database peek links', () => {
    expect(parseNotionPageId(`https://www.notion.so/db-view?p=${ID}&pm=s`)).toBe(UUID);
  });

  it.each([[''], ['hello'], ['https://example.com/Page-' + ID], ['http://www.notion.so/' + ID], ['https://www.notion.so/no-id-here'], ['https://evilnotion.so/' + ID], ['https://evilnotion.com/' + ID], ['https://notion.com.evil.example/Page-' + ID], ['https://app.notion.com.evil.example/p/x/Page-' + ID], ['http://app.notion.com/p/x/Page-' + ID]])(
    'rejects %s',
    (input) => {
      expect(parseNotionPageId(input)).toBeNull();
    },
  );

  it('builds a clickable link', () => {
    expect(notionPageLink(UUID)).toBe(`https://www.notion.so/${ID}`);
  });
});
