const HEX32 = /[0-9a-f]{32}/i;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function hyphenate(hex32: string): string {
  const h = hex32.toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** notion.so (classic), notion.com (app.notion.com, current share links) and notion.site (public pages). */
function isNotionHost(host: string): boolean {
  return ['notion.so', 'notion.com'].some((d) => host === d || host.endsWith(`.${d}`)) || host.endsWith('.notion.site');
}

/**
 * Extracts the page id from a pasted Notion link (or a bare id).
 * Returns the hyphenated lowercase UUID, or null if nothing valid was found.
 */
export function parseNotionPageId(input: string): string | null {
  const text = input.trim();
  if (text.length === 0) return null;

  // Bare id
  if (/^[0-9a-f]{32}$/i.test(text)) return hyphenate(text);
  if (new RegExp(`^${UUID.source}$`, 'i').test(text)) return text.toLowerCase();

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !isNotionHost(url.hostname.toLowerCase())) return null;

  // The page id is the trailing 32 hex chars of the last path segment ("My-Page-<id>").
  const lastSegment = url.pathname.split('/').filter(Boolean).pop() ?? '';
  const fromPath = lastSegment.replace(/-/g, '').match(/[0-9a-f]{32}$/i) ?? lastSegment.match(HEX32);
  if (fromPath) return hyphenate(fromPath[0]);

  // Pages opened from a database peek use ?p=<id>.
  const p = url.searchParams.get('p');
  if (p && /^[0-9a-f]{32}$/i.test(p.replace(/-/g, ''))) return hyphenate(p.replace(/-/g, ''));
  return null;
}

/** A link users can click to open the page in Notion. */
export function notionPageLink(pageId: string): string {
  return `https://www.notion.so/${pageId.replace(/-/g, '')}`;
}
