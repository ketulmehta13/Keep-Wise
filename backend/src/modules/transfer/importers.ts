import { JSDOM } from 'jsdom';

/** One thing to import, whatever file it came from. */
export interface ImportEntry {
  url?: string;
  /** Free text for notes (entries without a URL). */
  text?: string;
  title?: string;
  note?: string;
  tags: string[];
  /** Folder / collection name in the source app. */
  folder?: string;
  addedAt?: Date;
  isRead?: boolean;
  isFavourite?: boolean;
  isArchived?: boolean;
}

export type ImportFormat = 'bookmarks' | 'csv' | 'json' | 'text';

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`]+/gi;
// Browser root folders that shouldn't become collections.
const ROOT_FOLDERS = /^(bookmarks( bar| toolbar| menu)?|other bookmarks|mobile bookmarks|favorites( bar)?|favourites( bar)?|imported( from .*)?|unsorted bookmarks)$/i;

const clean = (s: string | null | undefined, max: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max) || undefined;
const splitTags = (s: string | null | undefined) =>
  (s ?? '')
    .split(/[|,;]/)
    .map((t) => t.trim())
    .filter(Boolean);

/** Unix seconds / ms or an ISO-ish date string → Date (only plausible dates). */
function toDate(v: unknown): Date | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  let d: Date;
  if (typeof v === 'number' || /^\d+$/.test(String(v))) {
    const n = Number(v);
    d = new Date(n < 1e11 ? n * 1000 : n > 1e14 ? n / 1000 : n); // seconds, ms or µs (Firefox)
  } else d = new Date(String(v));
  const t = d.getTime();
  return Number.isFinite(t) && t > Date.UTC(1995, 0, 1) && t <= Date.now() + 86_400_000 ? d : undefined;
}

export function detectFormat(filename: string, text: string): ImportFormat {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  const head = text.trimStart().slice(0, 500);
  if (ext === 'html' || ext === 'htm' || /<!DOCTYPE NETSCAPE-Bookmark/i.test(head) || /<dl[\s>]/i.test(text.slice(0, 5000))) return 'bookmarks';
  if (ext === 'json' || head.startsWith('{') || head.startsWith('[')) return 'json';
  if (ext === 'csv') return 'csv';
  const firstLine = head.split(/\r?\n/)[0] ?? '';
  if (/(^|,)\s*"?(url|link|href)"?\s*(,|$)/i.test(firstLine)) return 'csv';
  return 'text';
}

/** Netscape bookmark file (Chrome, Firefox, Safari, Edge exports; Pinboard and others too). */
export function parseBookmarksHtml(html: string): ImportEntry[] {
  const { document } = new JSDOM(html).window;
  const entries: ImportEntry[] = [];
  for (const a of document.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') ?? '';
    if (!/^https?:/i.test(href)) continue; // skip javascript:, place:, file: …
    // Innermost folder: the <H3> heading the enclosing <DL> belongs to.
    let folder: string | undefined;
    for (let dl = a.closest('dl'); dl && !folder; dl = dl.parentElement?.closest('dl') ?? null) {
      let el = dl.previousElementSibling;
      while (el && el.tagName !== 'H3') el = el.previousElementSibling;
      const name = clean(el?.textContent, 80);
      if (!el || !name) continue;
      if (el.hasAttribute('personal_toolbar_folder') || ROOT_FOLDERS.test(name)) break;
      folder = name;
    }
    // A <DD> right after the bookmark's <DT> is its description.
    const dt = a.closest('dt');
    const dd = dt?.nextElementSibling?.tagName === 'DD' ? dt.nextElementSibling : null;
    entries.push({
      url: href,
      title: clean(a.textContent, 500),
      note: clean(dd?.textContent, 5000),
      tags: splitTags(a.getAttribute('tags')),
      folder,
      addedAt: toDate(a.getAttribute('add_date')),
    });
  }
  return entries;
}

/** RFC 4180-ish CSV: quoted fields, escaped quotes, CRLF/LF, newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/** CSV with a header row: Pocket, Instapaper, Raindrop, KeepWise and generic url/title lists. */
export function parseCsvEntries(text: string): ImportEntry[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const cols = header.map((h) => h.trim().toLowerCase());
  const find = (re: RegExp) => cols.findIndex((c) => re.test(c));
  const iUrl = find(/^(url|link|href|address)$/);
  if (iUrl < 0) return [];
  const iTitle = find(/^(title|name)$/);
  const iTags = find(/^tags?$/);
  const iFolder = find(/^(folder|collection)$/);
  const iNote = find(/^(note|notes|description|excerpt|selection)$/);
  const iTime = find(/^(time_added|timestamp|created|created_at|date|added|add_date)$/);
  const iStatus = find(/^status$/);
  const iFav = find(/^(favorite|favourite|starred|important)$/);
  const iRead = find(/^(read|is_read)$/);
  const get = (r: string[], i: number) => (i >= 0 ? r[i]?.trim() : undefined);
  const truthy = (v: string | undefined) => /^(1|true|yes|y)$/i.test(v ?? '');

  return rows.map((r) => {
    const status = get(r, iStatus)?.toLowerCase();
    const folder = clean(get(r, iFolder), 80);
    return {
      url: get(r, iUrl),
      title: clean(get(r, iTitle), 500),
      note: clean(get(r, iNote), 5000),
      tags: splitTags(get(r, iTags)),
      folder: folder && !/^(unread|archive|starred)$/i.test(folder) ? folder : undefined,
      addedAt: toDate(get(r, iTime)),
      isRead: status === 'archive' || status === 'read' || truthy(get(r, iRead)),
      isFavourite: truthy(get(r, iFav)),
    };
  });
}

/** KeepWise JSON export, or any JSON array of objects with a url/href/link field. */
export function parseJsonEntries(text: string): ImportEntry[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  const list: unknown[] = Array.isArray(data)
    ? data
    : Array.isArray((data as { items?: unknown[] })?.items)
      ? (data as { items: unknown[] }).items
      : Array.isArray((data as { bookmarks?: unknown[] })?.bookmarks)
        ? (data as { bookmarks: unknown[] }).bookmarks
        : [];
  return list
    .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
    .map((o) => {
      const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : undefined);
      const url = str('url') ?? str('href') ?? str('link');
      const tags = Array.isArray(o.tags) ? o.tags.filter((t): t is string => typeof t === 'string') : splitTags(str('tags'));
      return {
        url,
        // Notes from a KeepWise export keep their body.
        text: !url && str('type') === 'note' ? str('content') : undefined,
        title: clean(str('title') ?? str('name'), 500),
        note: clean(str('note') ?? str('description') ?? str('excerpt'), 5000),
        tags,
        folder: clean(str('collection') ?? str('folder'), 80),
        addedAt: toDate(o.createdAt ?? o.created ?? o.time_added ?? o.add_date),
        isRead: o.isRead === true,
        isFavourite: o.isFavourite === true || o.favorite === true,
        isArchived: o.isArchived === true,
      };
    });
}

/** Plain text / Markdown: every http(s) URL found becomes a link. */
export function parseTextEntries(text: string): ImportEntry[] {
  return [...text.matchAll(URL_IN_TEXT)].map((m) => ({ url: m[0].replace(/[).,;:!?\]]+$/, ''), tags: [] }));
}

const BOM = String.fromCharCode(0xfeff);

export function parseImport(filename: string, raw: string): { format: ImportFormat; entries: ImportEntry[] } {
  const text = (raw.startsWith(BOM) ? raw.slice(1) : raw);
  const format = detectFormat(filename, text);
  const entries =
    format === 'bookmarks'
      ? parseBookmarksHtml(text)
      : format === 'json'
        ? parseJsonEntries(text)
        : format === 'csv'
          ? parseCsvEntries(text)
          : parseTextEntries(text);
  return { format, entries };
}
