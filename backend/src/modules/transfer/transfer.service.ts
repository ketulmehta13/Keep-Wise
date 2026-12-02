import { Types } from 'mongoose';
import { ItemModel } from '../items/item.model';
import { CollectionModel } from '../collections/collection.model';
import { requireCollectionRole } from '../collections/access';
import { HighlightModel } from '../highlights/highlight.model';
import { normalizeTags, MAX_TAGS_PER_ITEM } from '../tags/tag.model';
import { ensureTags } from '../tags/tags.service';
import { logActivity } from '../activity/activity.service';
import { enqueueItem } from '../../jobs';
import { aiEnabledForUser } from '../../services/ai/policy';
import { emitLibraryChanged } from '../../realtime';
import { classifyInput, hostnameOf, normalizeUrl } from '../../utils/url';
import { toObjectId } from '../../utils/objectId';
import { ApiError } from '../../utils/ApiError';
import { decryptJson } from '../../utils/crypto';
import { parseImport, type ImportFormat } from './importers';

export const MAX_IMPORT_ITEMS = 5000;
const MAX_NEW_COLLECTIONS = 50;
const MAX_EXPORT_ITEMS = 50_000;

export interface ImportReport {
  format: ImportFormat;
  found: number;
  imported: number;
  duplicates: number;
  invalid: number;
  collectionsCreated: number;
  truncated: boolean;
}

/**
 * Imports bookmarks / CSV / JSON / text. Items are inserted in one batch and then go
 * through the normal background pipeline (fetch → AI), so the request returns quickly
 * and the library fills in live. Existing URLs (and repeats within the file) are skipped.
 */
export async function importLibrary(userId: string, filename: string, raw: string, opts: { collectionId?: string | null } = {}): Promise<ImportReport> {
  const { format, entries: all } = parseImport(filename, raw);
  if (!all.length) throw ApiError.badRequest('No links or notes found in that file');
  const truncated = all.length > MAX_IMPORT_ITEMS;
  const entries = all.slice(0, MAX_IMPORT_ITEMS);
  const uid = toObjectId(userId);

  if (opts.collectionId) await requireCollectionRole(opts.collectionId, userId, 'editor');

  // Skip URLs already in the library and repeats inside the file.
  const normalized = entries.map((e) => (e.url ? normalizeUrl(e.url) : null));
  const existing = new Set(
    (await ItemModel.find({ userId: uid, normalizedUrl: { $in: normalized.filter(Boolean) } }, { normalizedUrl: 1 }).lean()).map((i) => i.normalizedUrl),
  );

  // Folders → collections (reuse ones you own with the same name).
  const folderIds = new Map<string, Types.ObjectId>();
  let collectionsCreated = 0;
  if (!opts.collectionId) {
    const owned = await CollectionModel.find({ ownerId: uid }, { name: 1 }).lean();
    for (const c of owned) folderIds.set(c.name.toLowerCase(), c._id);
  }
  const collectionFor = async (folder: string | undefined): Promise<Types.ObjectId | null> => {
    if (opts.collectionId) return toObjectId(opts.collectionId);
    if (!folder) return null;
    const key = folder.toLowerCase();
    const known = folderIds.get(key);
    if (known) return known;
    if (collectionsCreated >= MAX_NEW_COLLECTIONS) return null;
    const created = await CollectionModel.create({ name: folder, ownerId: uid, members: [{ userId: uid, role: 'owner' }] });
    collectionsCreated += 1;
    folderIds.set(key, created._id);
    return created._id;
  };

  const now = new Date();
  const enrich = await aiEnabledForUser(userId);
  const docs: Array<Record<string, unknown>> = [];
  const allTags = new Set<string>();
  let duplicates = 0;
  let invalid = 0;

  for (const [i, e] of entries.entries()) {
    const tags = normalizeTags(e.tags).slice(0, MAX_TAGS_PER_ITEM);
    const common = {
      _id: new Types.ObjectId(),
      userId: uid,
      collectionId: await collectionFor(e.folder),
      tags,
      note: e.note ?? '',
      isRead: Boolean(e.isRead),
      readAt: e.isRead ? now : undefined,
      isFavourite: Boolean(e.isFavourite),
      isArchived: Boolean(e.isArchived),
      source: 'import',
      createdAt: e.addedAt ?? now,
      updatedAt: now,
    };

    if (e.url) {
      const norm = normalized[i];
      const parsed = classifyInput(e.url);
      if (!norm || parsed.type === 'note') {
        invalid += 1;
        continue;
      }
      if (existing.has(norm)) {
        duplicates += 1;
        continue;
      }
      existing.add(norm);
      const host = hostnameOf(parsed.url);
      docs.push({
        ...common,
        type: parsed.type,
        url: parsed.url,
        normalizedUrl: norm,
        title: e.title || (parsed.type === 'youtube' ? 'YouTube video' : (host ?? parsed.url)),
        status: 'pending',
        aiStatus: 'none',
        meta:
          parsed.type === 'youtube'
            ? { siteName: 'YouTube', coverImage: `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`, youtube: { videoId: parsed.videoId } }
            : { siteName: host },
      });
    } else if (e.text?.trim()) {
      docs.push({
        ...common,
        type: 'note',
        title: e.title || e.text.trim().split('\n')[0]!.slice(0, 120),
        content: e.text.slice(0, 200_000),
        status: 'ready',
        aiStatus: enrich ? 'pending' : 'skipped',
      });
    } else {
      invalid += 1;
      continue;
    }
    tags.forEach((t) => allTags.add(t));
  }

  if (docs.length) {
    // Timestamps are set above so imported items keep their original "saved" date.
    await ItemModel.insertMany(docs, { ordered: false, timestamps: false });
    await ensureTags(userId, [...allTags]);
    for (const d of docs) enqueueItem(String(d._id), d.status === 'pending' ? 'process' : 'enrich');
  }
  if (docs.length || collectionsCreated) emitLibraryChanged(userId);
  logActivity({ userId, action: 'items.imported', entityType: 'user', entityId: userId, meta: { format, imported: docs.length, duplicates } });

  return { format, found: all.length, imported: docs.length, duplicates, invalid, collectionsCreated, truncated };
}

/* ---------------------------------- Export ---------------------------------- */

export type ExportFormat = 'json' | 'csv' | 'html' | 'markdown';

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Quotes a CSV cell and defuses spreadsheet formulas (CSV injection). */
function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function loadExport(userId: string) {
  const uid = toObjectId(userId);
  const [items, collections] = await Promise.all([
    // embedding / contentHtml are hidden by default; only the encrypted body is added.
    ItemModel.find({ userId: uid }).select('+secret').sort({ createdAt: -1 }).limit(MAX_EXPORT_ITEMS).lean(),
    CollectionModel.find({ 'members.userId': uid }, { name: 1, description: 1, emoji: 1, color: 1 }).lean(),
  ]);
  const collectionName = new Map(collections.map((c) => [String(c._id), c.name]));
  // Your export is yours: private notes are decrypted into it.
  for (const item of items) {
    if (item.isPrivate && item.secret) Object.assign(item, decryptJson<{ content: string; note: string }>(item.secret, String(item._id)));
    delete item.secret;
  }
  return { items, collections, collectionName };
}

export async function exportLibrary(userId: string, format: ExportFormat): Promise<{ body: string; contentType: string; ext: string }> {
  if (format === 'markdown') return { body: await exportHighlightsMarkdown(userId), contentType: 'text/markdown; charset=utf-8', ext: 'md' };
  const { items, collections, collectionName } = await loadExport(userId);
  const colOf = (id: unknown) => (id ? (collectionName.get(String(id)) ?? null) : null);

  if (format === 'json') {
    const highlights = await HighlightModel.find({ userId: toObjectId(userId) }, { itemId: 1, text: 1, note: 1, color: 1, createdAt: 1 }).lean();
    const body = JSON.stringify(
      {
        app: 'KeepWise',
        version: 1,
        exportedAt: new Date().toISOString(),
        collections: collections.map((c) => ({ id: String(c._id), name: c.name, description: c.description ?? '', emoji: c.emoji ?? null, color: c.color ?? null })),
        items: items.map((i) => ({
          id: String(i._id),
          type: i.type,
          url: i.url ?? null,
          title: i.title,
          description: i.description ?? null,
          note: i.note ?? '',
          summary: i.summary ?? null,
          content: i.content ?? '',
          tags: i.tags ?? [],
          category: i.category ?? null,
          collection: colOf(i.collectionId),
          isFavourite: i.isFavourite,
          isRead: i.isRead,
          isArchived: i.isArchived,
          createdAt: i.createdAt,
        })),
        highlights: highlights.map((h) => ({ itemId: String(h.itemId), text: h.text, note: h.note ?? '', color: h.color, createdAt: h.createdAt })),
      },
      null,
      2,
    );
    return { body, contentType: 'application/json; charset=utf-8', ext: 'json' };
  }

  if (format === 'csv') {
    const header = ['url', 'title', 'type', 'tags', 'collection', 'note', 'summary', 'favourite', 'read', 'archived', 'created_at'];
    const rows = items.map((i) =>
      [i.url ?? '', i.title, i.type, (i.tags ?? []).join('|'), colOf(i.collectionId) ?? '', i.note ?? '', i.summary ?? '', i.isFavourite, i.isRead, i.isArchived, i.createdAt.toISOString()]
        .map(csvCell)
        .join(','),
    );
    // BOM so Excel opens UTF-8 correctly.
    return { body: `${String.fromCharCode(0xfeff)}${[header.join(','), ...rows].join('\r\n')}\r\n`, contentType: 'text/csv; charset=utf-8', ext: 'csv' };
  }

  // Netscape bookmark file: one folder per collection; notes have no URL and are skipped.
  const groups = new Map<string, typeof items>();
  for (const i of items) {
    if (!i.url) continue;
    const key = colOf(i.collectionId) ?? '';
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const link = (i: (typeof items)[number], indent: string) => {
    const tags = i.tags?.length ? ` TAGS="${escapeHtml(i.tags.join(','))}"` : '';
    const line = `${indent}<DT><A HREF="${escapeHtml(i.url!)}" ADD_DATE="${Math.floor(i.createdAt.getTime() / 1000)}"${tags}>${escapeHtml(i.title || i.url!)}</A>`;
    return i.note ? `${line}\n${indent}<DD>${escapeHtml(i.note)}` : line;
  };
  const lines = ['<!DOCTYPE NETSCAPE-Bookmark-file-1>', '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">', '<TITLE>KeepWise</TITLE>', '<H1>KeepWise</H1>', '<DL><p>'];
  for (const [name, list] of groups) {
    if (!name) continue;
    lines.push(`    <DT><H3>${escapeHtml(name)}</H3>`, '    <DL><p>', ...list.map((i) => link(i, '        ')), '    </DL><p>');
  }
  lines.push(...(groups.get('') ?? []).map((i) => link(i, '    ')), '</DL><p>');
  return { body: `${lines.join('\n')}\n`, contentType: 'text/html; charset=utf-8', ext: 'html' };
}

/** Highlights grouped by item, ready for Obsidian / Notion / any Markdown notes app. */
async function exportHighlightsMarkdown(userId: string): Promise<string> {
  const highlights = await HighlightModel.find({ userId: toObjectId(userId) }).sort({ itemId: 1, createdAt: 1 }).lean();
  const items = await ItemModel.find({ _id: { $in: [...new Set(highlights.map((h) => String(h.itemId)))].map(toObjectId) } }, { title: 1, url: 1 }).lean();
  const byId = new Map(items.map((i) => [String(i._id), i]));
  const out = ['# KeepWise highlights', '', `_Exported ${new Date().toISOString().slice(0, 10)}_`, ''];
  let current = '';
  for (const h of highlights) {
    const item = byId.get(String(h.itemId));
    if (!item) continue;
    if (current !== String(h.itemId)) {
      current = String(h.itemId);
      const title = (item.title || 'Untitled').replace(/[[\]]/g, '');
      out.push(item.url ? `## [${title}](${item.url})` : `## ${title}`, '');
    }
    out.push(...h.text.split('\n').map((l) => `> ${l}`), '');
    if (h.note) out.push(`**Note:** ${h.note}`, '');
  }
  if (out.length === 4) out.push('No highlights yet.');
  return `${out.join('\n')}\n`;
}
