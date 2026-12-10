import type { Types } from 'mongoose';
import { ItemModel } from '../items/item.model';
import { HighlightModel } from '../highlights/highlight.model';
import { CollectionModel } from '../collections/collection.model';
import { hasRole, roleOf } from '../collections/access';
import { removeFile, type StoredFile } from '../../services/storage';
import { emitLibraryChanged } from '../../realtime';
import { logger } from '../../config/logger';
import { toObjectId } from '../../utils/objectId';
import { TRASH_DAYS, TrashModel } from './trash.model';

type RawItem = { _id: Types.ObjectId; userId: Types.ObjectId; collectionId?: Types.ObjectId | null; [key: string]: unknown };

export interface TrashItemDTO {
  itemId: string;
  title: string;
  type: string;
  url: string | null;
  siteName: string | null;
  highlightCount: number;
  deletedAt: string;
  purgeAt: string;
  /** False when someone else owns it (you deleted it from a shared collection). */
  owned: boolean;
}

/** Entries a user may see and act on: their own items, and items they deleted. */
const visibleTo = (userId: string) => ({ $or: [{ userId: toObjectId(userId) }, { deletedBy: toObjectId(userId) }] });

/**
 * Moves items (and their highlights) into the Trash. Writes the Trash copy first, then
 * removes the originals, so a failure midway never loses an item. Uploaded files stay in
 * storage until the Trash entry is purged.
 */
export async function moveToTrash(itemIds: Types.ObjectId[], deletedBy: string): Promise<number> {
  if (!itemIds.length) return 0;
  // Raw documents: every field, including ones the model hides (secret, contentHtml, embedding).
  const docs = (await ItemModel.collection.find({ _id: { $in: itemIds } }).toArray()) as unknown as RawItem[];
  if (!docs.length) return 0;
  const ids = docs.map((d) => d._id);
  const highlights = await HighlightModel.collection.find({ itemId: { $in: ids } }).toArray();
  const byItem = new Map<string, typeof highlights>();
  for (const h of highlights) {
    const key = String(h.itemId);
    byItem.set(key, [...(byItem.get(key) ?? []), h]);
  }

  const now = new Date();
  const purgeAt = new Date(now.getTime() + TRASH_DAYS * 86_400_000);
  await TrashModel.collection.deleteMany({ itemId: { $in: ids } });
  await TrashModel.collection.insertMany(
    docs.map((d) => {
      const meta = (d.meta ?? {}) as { siteName?: string };
      const own = byItem.get(String(d._id)) ?? [];
      return {
        userId: d.userId,
        deletedBy: toObjectId(deletedBy),
        itemId: d._id,
        title: typeof d.title === 'string' ? d.title : '',
        type: String(d.type),
        url: typeof d.url === 'string' ? d.url : undefined,
        siteName: meta.siteName,
        hasFile: Boolean(d.file),
        highlightCount: own.length,
        doc: d,
        highlights: own,
        deletedAt: now,
        purgeAt,
      };
    }),
  );
  await ItemModel.collection.deleteMany({ _id: { $in: ids } });
  await HighlightModel.collection.deleteMany({ itemId: { $in: ids } });
  return docs.length;
}

export async function listTrash(userId: string): Promise<TrashItemDTO[]> {
  const rows = await TrashModel.find(visibleTo(userId), { doc: 0, highlights: 0 }).sort({ deletedAt: -1 }).limit(500).lean();
  return rows.map((r) => ({
    itemId: String(r.itemId),
    title: r.title || 'Untitled',
    type: r.type,
    url: r.url ?? null,
    siteName: r.siteName ?? null,
    highlightCount: r.highlightCount ?? 0,
    deletedAt: r.deletedAt.toISOString(),
    purgeAt: r.purgeAt.toISOString(),
    owned: String(r.userId) === userId,
  }));
}

/**
 * Puts items back exactly as they were (same id, text, tags, highlights). An item goes back
 * into its collection only if that collection still exists and its owner can still file
 * there; otherwise it returns unfiled.
 */
export async function restoreFromTrash(userId: string, itemIds: string[]): Promise<number> {
  const entries = await TrashModel.collection.find({ ...visibleTo(userId), itemId: { $in: itemIds.map(toObjectId) } }).toArray();
  const touched = new Set<string>();
  let restored = 0;
  for (const entry of entries) {
    const doc = { ...(entry.doc as RawItem) };
    if (doc.collectionId) {
      const collection = await CollectionModel.findById(doc.collectionId, { members: 1 }).lean();
      if (collection && hasRole(roleOf(collection, String(doc.userId)), 'editor')) touched.add(String(doc.collectionId));
      else doc.collectionId = null;
    }
    try {
      await ItemModel.collection.insertOne(doc);
    } catch (err) {
      // Already back (a double click, or another tab): just drop the Trash copy.
      if ((err as { code?: number }).code !== 11000) throw err;
    }
    const highlights = (entry.highlights ?? []) as Array<Record<string, unknown>>;
    if (highlights.length) await HighlightModel.collection.insertMany(highlights, { ordered: false }).catch(() => undefined);
    await TrashModel.collection.deleteOne({ _id: entry._id });
    restored += 1;
    emitLibraryChanged(String(doc.userId), [...touched]);
  }
  if (restored) emitLibraryChanged(userId, [...touched]);
  return restored;
}

async function purgeEntries(entries: Array<{ _id: Types.ObjectId; doc: unknown }>): Promise<number> {
  for (const entry of entries) {
    const file = (entry.doc as { file?: StoredFile }).file;
    if (file) {
      try {
        await removeFile(file);
      } catch (err) {
        logger.warn({ err, trashId: String(entry._id) }, 'Trash purge: could not remove a stored file');
      }
    }
  }
  const res = await TrashModel.collection.deleteMany({ _id: { $in: entries.map((e) => e._id) } });
  return res.deletedCount;
}

/** Deletes Trash entries for good (some, or all the user can see), with their uploaded files. */
export async function deleteForever(userId: string, itemIds?: string[]): Promise<number> {
  const filter = { ...visibleTo(userId), ...(itemIds ? { itemId: { $in: itemIds.map(toObjectId) } } : {}) };
  const entries = (await TrashModel.collection.find(filter, { projection: { 'doc.file': 1 } }).toArray()) as unknown as Array<{ _id: Types.ObjectId; doc: unknown }>;
  return entries.length ? purgeEntries(entries) : 0;
}

/** Scheduler: removes entries older than TRASH_DAYS. */
export async function purgeExpiredTrash(limit = 200): Promise<number> {
  const entries = (await TrashModel.collection
    .find({ purgeAt: { $lte: new Date() } }, { projection: { 'doc.file': 1 }, limit })
    .toArray()) as unknown as Array<{ _id: Types.ObjectId; doc: unknown }>;
  return entries.length ? purgeEntries(entries) : 0;
}

/** Account deletion: everything in the user's own Trash, files included. */
export async function purgeUserTrash(userId: string): Promise<number> {
  const entries = (await TrashModel.collection
    .find({ userId: toObjectId(userId) }, { projection: { 'doc.file': 1 } })
    .toArray()) as unknown as Array<{ _id: Types.ObjectId; doc: unknown }>;
  return entries.length ? purgeEntries(entries) : 0;
}
