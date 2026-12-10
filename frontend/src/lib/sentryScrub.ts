/**
 * Privacy filter for browser error reports. Pure (no Sentry import) so it can be unit-tested
 * and so it ships in the main bundle at no cost.
 *
 * Keeps: error type, message, stack, page path, browser. Drops: query strings (search text),
 * cookies, request bodies, console output, click/input breadcrumbs (they can quote page text),
 * and every user field except the id.
 */

type Crumb = { category?: string; message?: string; data?: Record<string, unknown> };
type ScrubbableEvent = {
  request?: { url?: string; headers?: Record<string, string>; cookies?: unknown; data?: unknown; query_string?: unknown };
  user?: { id?: string | number } & Record<string, unknown>;
  breadcrumbs?: Crumb[];
  transaction?: string;
};

export function stripQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

const DROPPED_CATEGORIES = new Set(['console', 'ui.click', 'ui.input', 'ui.keypress']);

function scrubCrumb(c: Crumb): Crumb | null {
  if (c.category && DROPPED_CATEGORIES.has(c.category)) return null;
  if (!c.data) return c;
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c.data)) {
    if (k === 'body' || k === 'request_body' || k === 'response_body' || k === 'arguments') continue;
    data[k] = (k === 'url' || k === 'to' || k === 'from') && typeof v === 'string' ? stripQuery(v) : v;
  }
  return { ...c, data };
}

export function scrubEvent<T extends ScrubbableEvent>(event: T): T {
  if (event.request) {
    const ua = event.request.headers?.['User-Agent'] ?? event.request.headers?.['user-agent'];
    event.request = {
      url: event.request.url ? stripQuery(event.request.url) : undefined,
      headers: ua ? { 'User-Agent': ua } : undefined,
    };
  }
  if (event.user) event.user = event.user.id !== undefined ? { id: event.user.id } : undefined;
  if (event.breadcrumbs) event.breadcrumbs = event.breadcrumbs.map(scrubCrumb).filter((c): c is Crumb => c !== null);
  if (event.transaction) event.transaction = stripQuery(event.transaction);
  return event;
}
