import path from 'node:path';
import type { QueryFilter, Types } from 'mongoose';
import { ItemModel, toItemDTO, type Item, type ItemDTO, type ItemDoc } from './item.model';
import { CollectionModel, type CollectionRole } from '../collections/collection.model';
import { collectionIdsWithRole, hasRole, requireCollectionRole, roleOf } from '../collections/access';
import { ensureTags } from '../tags/tags.service';
import { normalizeTags } from '../tags/tag.model';
import { logActivity } from '../activity/activity.service';
import { aiActive, enqueueItem } from '../../jobs';
import { applyRules } from '../rules/rules.engine';
import { getEmbedder } from '../../services/ai';
import { emitItemChanged, emitLibraryChanged, type ItemAction } from '../../realtime';

/** Tell the owner's other tabs/devices and collection collaborators that an item changed. */
function announce(item: ItemDoc, action: ItemAction, alsoCollectionIds: Array<string | null> = []) {
  emitItemChanged({
    itemId: String(item._id),
    userId: String(item.userId),
    collectionIds: [item.collectionId ? String(item.collectionId) : null, ...alsoCollectionIds],
    action,
  });
}
import { removeFile, saveFile } from '../../services/storage';
import { ALLOWED_UPLOADS, sniffMime } from '../../utils/fileType';
import { classifyInput, hostnameOf, normalizeUrl } from '../../utils/url';
import { decodeCursor, encodeCursor } from '../../utils/pagination';
import { toObjectId } from '../../utils/objectId';
import { ApiError } from '../../utils/ApiError';
import type { BulkInput, CreateItemInput, ListItemsQuery, UpdateItemInput, UploadFields } from './items.schema';

type Dtoable = Parameters<typeof toItemDTO>[0];
const dto = (doc: ItemDoc | Dtoable, withContent = false): ItemDTO =>
  toItemDTO(('toObject' in doc ? doc.toObject() : doc) as Dtoable, { withContent });

function titleFromText(text: string): string {
  const first = text
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').trim())
    .find(Boolean);
  if (!first) return 'Untitled note';
  return first.length > 120 ? `${first.slice(0, 117)}…` : first;
}

async function assertCanFile(collectionId: string | null | undefined, userId: string): Promise<void> {
  if (collectionId) await requireCollectionRole(collectionId, userId, 'editor');
}

/**
 * Loads an item the user may access: their own items, or items in a collection
 * where they hold at least `need`. Others get 404 so existence isn't leaked.
 */
export async function loadItem(id: string, userId: string, need: CollectionRole): Promise<ItemDoc> {
  const item = await ItemModel.findById(id);
  if (!item) throw ApiError.notFound('Item not found');
  if (String(item.userId) === userId) return item;

  if (item.collectionId) {
    const collection = await CollectionModel.findById(item.collectionId, { members: 1 }).lean();
    const role = collection ? roleOf(collection, userId) : null;
    if (hasRole(role, need)) return item;
    if (role) throw ApiError.forbidden('You can view this item but not change it');
  }
  throw ApiError.notFound('Item not found');
}

export async function createItem(userId: string, input: CreateItemInput): Promise<ItemDTO> {
  await assertCanFile(input.collectionId, userId);
  const tags = normalizeTags(input.tags);
  const parsed = classifyInput(input.input);
  const base = {
    userId: toObjectId(userId),
    collectionId: input.collectionId ? toObjectId(input.collectionId) : null,
    tags,
    note: input.note ?? '',
    source: input.source ?? 'web',
  };

  let fields: Partial<Item>;
  if (parsed.type === 'note') {
    fields = {
      type: 'note',
      title: input.title || titleFromText(parsed.text),
      content: parsed.text,
      status: 'ready', // nothing to fetch; goes straight to AI enrichment
      aiStatus: aiActive() ? 'pending' : 'skipped',
    };
  } else {
    const host = hostnameOf(parsed.url);
    fields = {
      type: parsed.type,
      url: parsed.url,
      normalizedUrl: normalizeUrl(parsed.url) ?? undefined,
      title: input.title || (parsed.type === 'youtube' ? 'YouTube video' : (host ?? parsed.url)),
      status: 'pending', // filled in by the processing pipeline
      meta:
        parsed.type === 'youtube'
          ? {
              siteName: 'YouTube',
              coverImage: `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`,
              youtube: { videoId: parsed.videoId },
            }
          : { siteName: host },
    } as Partial<Item>;
  }

  const item = await ItemModel.create({ ...base, ...fields });
  await ensureTags(userId, tags);
  // Items that skip the pipeline (notes without AI) get user rules applied right away.
  if (item.status === 'ready' && item.aiStatus !== 'pending' && (await applyRules(item)).length) await item.save();
  if (item.status === 'pending') enqueueItem(String(item._id));
  else if (item.aiStatus === 'pending') enqueueItem(String(item._id), 'enrich');
  logActivity({ userId, action: 'item.created', entityType: 'item', entityId: item._id, collectionId: item.collectionId, meta: { type: item.type } });
  announce(item, 'created');
  return dto(item, true);
}

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

export async function createFromUpload(userId: string, file: UploadedFile, fields: UploadFields): Promise<ItemDTO> {
  const mimeType = sniffMime(file.buffer);
  if (!mimeType) {
    throw new ApiError(415, 'Only PNG, JPEG, GIF and WebP images or PDF files can be uploaded', 'UNSUPPORTED_MEDIA_TYPE');
  }
  await assertCanFile(fields.collectionId, userId);

  const { ext, kind } = ALLOWED_UPLOADS[mimeType];
  // Multer decodes header filenames as latin1; recover UTF-8 names.
  const originalName = path.basename(Buffer.from(file.originalname, 'latin1').toString('utf8')).slice(0, 255);
  const tags = normalizeTags(fields.tags);
  const stored = await saveFile(file.buffer, { userId, mimeType, ext });

  try {
    const item = await ItemModel.create({
      userId: toObjectId(userId),
      collectionId: fields.collectionId ? toObjectId(fields.collectionId) : null,
      type: kind,
      title: fields.title || originalName.replace(/\.[^.]+$/, '') || (kind === 'pdf' ? 'PDF document' : 'Image'),
      note: fields.note ?? '',
      tags,
      status: 'pending', // OCR / PDF text extraction happens in the pipeline
      source: fields.source ?? 'web',
      file: { ...stored, mimeType, size: file.size, originalName },
      meta: kind === 'image' ? { coverImage: stored.url } : {},
    });
    await ensureTags(userId, tags);
    enqueueItem(String(item._id));
    logActivity({ userId, action: 'item.created', entityType: 'item', entityId: item._id, collectionId: item.collectionId, meta: { type: kind } });
    announce(item, 'created');
    return dto(item, true);
  } catch (err) {
    await removeFile(stored);
    throw err;
  }
}

export async function listItems(userId: string, q: ListItemsQuery): Promise<{ items: ItemDTO[]; nextCursor: string | null }> {
  const and: QueryFilter<Item>[] = [];

  if (q.collectionId && q.collectionId !== 'none') {
    await requireCollectionRole(q.collectionId, userId, 'viewer');
    and.push({ collectionId: toObjectId(q.collectionId) });
  } else {
    and.push({ userId: toObjectId(userId) });
    if (q.collectionId === 'none') and.push({ collectionId: null });
  }

  and.push({ isArchived: q.archived ?? false });
  if (q.favourite !== undefined) and.push({ isFavourite: q.favourite });
  if (q.type) and.push({ type: q.type });
  if (q.tag) {
    const [tag] = normalizeTags([q.tag]);
    if (tag) and.push({ tags: tag });
  }
  if (q.read) and.push({ isRead: q.read === 'read' });
  if (q.status) and.push({ status: q.status });
  if (q.from || q.to) {
    and.push({ createdAt: { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) } });
  }
  if (q.cursor) {
    const c = decodeCursor(q.cursor);
    if (!c) throw ApiError.badRequest('Invalid cursor');
    and.push({ $or: [{ createdAt: { $lt: c.createdAt } }, { createdAt: c.createdAt, _id: { $lt: toObjectId(c.id) } }] });
  }

  const filter: QueryFilter<Item> = { $and: and };
  if (q.q) filter.$text = { $search: q.q };

  // Aggregation so `content` can be trimmed server-side: cards only need an excerpt,
  // and full article text would bloat every page of results.
  const rows = await ItemModel.aggregate<Dtoable & { _id: Types.ObjectId; createdAt: Date }>([
    { $match: filter },
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: q.limit + 1 },
    { $project: { embedding: 0, embeddingModel: 0, contentHtml: 0 } },
    { $set: { content: { $substrCP: [{ $ifNull: ['$content', ''] }, 0, 600] } } },
  ]);

  const hasMore = rows.length > q.limit;
  const page = hasMore ? rows.slice(0, q.limit) : rows;
  const last = page[page.length - 1];
  return {
    items: page.map((r) => dto(r as Dtoable)),
    nextCursor: hasMore && last ? encodeCursor(last.createdAt, String(last._id)) : null,
  };
}

export async function getItem(userId: string, id: string): Promise<ItemDTO> {
  return dto(await loadItem(id, userId, 'viewer'), true);
}

export async function updateItem(userId: string, id: string, patch: UpdateItemInput): Promise<ItemDTO> {
  const item = await loadItem(id, userId, 'editor');
  const previousCollection = item.collectionId ? String(item.collectionId) : null;

  if (patch.collectionId !== undefined) {
    const current = item.collectionId ? String(item.collectionId) : null;
    if (current !== patch.collectionId) {
      await assertCanFile(patch.collectionId, userId);
      item.collectionId = patch.collectionId ? toObjectId(patch.collectionId) : null;
    }
  }
  if (patch.content !== undefined) {
    if (item.type !== 'note') throw ApiError.badRequest('Only notes can be edited directly');
    item.content = patch.content;
  }
  if (patch.title !== undefined) {
    item.title = patch.title || (item.type === 'note' ? titleFromText(item.content) : item.title);
  }
  if (patch.note !== undefined) item.note = patch.note;
  if (patch.tags !== undefined) {
    item.tags = normalizeTags(patch.tags);
    await ensureTags(userId, item.tags);
  }
  if (patch.isFavourite !== undefined) item.isFavourite = patch.isFavourite;
  if (patch.isArchived !== undefined) item.isArchived = patch.isArchived;
  if (patch.isRead !== undefined && patch.isRead !== item.isRead) {
    item.isRead = patch.isRead;
    item.readAt = patch.isRead ? new Date() : undefined;
  }
  if (patch.readingProgress !== undefined) item.readingProgress = patch.readingProgress;

  await item.save();
  announce(item, 'updated', [previousCollection]);
  // Keep semantic search in sync with what the user wrote.
  if ((patch.content !== undefined || patch.title !== undefined || patch.note !== undefined) && getEmbedder()) {
    enqueueItem(String(item._id), 'embed');
  }
  return dto(item, true);
}

/** Re-runs the processing pipeline, e.g. after a failure or when a page has changed. */
export async function reprocessItem(userId: string, id: string): Promise<ItemDTO> {
  const item = await loadItem(id, userId, 'editor');
  if (item.type === 'note') {
    // Notes have nothing to fetch: just re-run AI enrichment.
    if (!aiActive()) throw ApiError.badRequest('AI is not configured');
    item.aiStatus = 'pending';
    item.aiError = undefined;
    await item.save();
    enqueueItem(String(item._id), 'enrich');
    announce(item, 'updated');
    return dto(item, true);
  }
  item.status = 'pending';
  item.processingError = undefined;
  await item.save();
  enqueueItem(String(item._id));
  return dto(item, true);
}

export async function deleteItem(userId: string, id: string): Promise<void> {
  const item = await loadItem(id, userId, 'editor');
  await item.deleteOne();
  if (item.file) await removeFile(item.file);
  logActivity({ userId, action: 'item.deleted', entityType: 'item', entityId: item._id, collectionId: item.collectionId });
  announce(item, 'deleted');
}

/** Applies one action to many items. Only items the user owns or can edit are touched. */
export async function bulkUpdate(userId: string, input: BulkInput): Promise<{ matched: number; modified: number }> {
  const editable: Types.ObjectId[] = await collectionIdsWithRole(userId, 'editor');
  const filter: QueryFilter<Item> = {
    _id: { $in: input.ids.map(toObjectId) },
    $or: [{ userId: toObjectId(userId) }, { collectionId: { $in: editable } }],
  };

  const apply = async (update: Record<string, unknown>) => {
    const res = await ItemModel.updateMany(filter, update);
    emitLibraryChanged(userId, [...editable.map(String), ...(input.action === 'move' && input.collectionId ? [input.collectionId] : [])]);
    return { matched: res.matchedCount, modified: res.modifiedCount };
  };

  switch (input.action) {
    case 'move':
      await assertCanFile(input.collectionId, userId);
      return apply({ $set: { collectionId: input.collectionId ? toObjectId(input.collectionId) : null } });
    case 'addTags': {
      const tags = normalizeTags(input.tags);
      await ensureTags(userId, tags);
      return apply({ $addToSet: { tags: { $each: tags } } });
    }
    case 'removeTags':
      return apply({ $pull: { tags: { $in: normalizeTags(input.tags) } } });
    case 'archive':
      return apply({ $set: { isArchived: true } });
    case 'unarchive':
      return apply({ $set: { isArchived: false } });
    case 'favourite':
      return apply({ $set: { isFavourite: true } });
    case 'unfavourite':
      return apply({ $set: { isFavourite: false } });
    case 'markRead':
      return apply({ $set: { isRead: true, readAt: new Date() } });
    case 'markUnread':
      return apply({ $set: { isRead: false }, $unset: { readAt: 1 } });
    case 'delete': {
      const doomed = await ItemModel.find(filter, { file: 1 }).lean();
      const res = await ItemModel.deleteMany({ _id: { $in: doomed.map((d) => d._id) } });
      await Promise.all(doomed.filter((d) => d.file).map((d) => removeFile(d.file!)));
      logActivity({ userId, action: 'item.bulkDeleted', entityType: 'item', meta: { count: res.deletedCount } });
      emitLibraryChanged(userId, editable.map(String));
      return { matched: doomed.length, modified: res.deletedCount };
    }
  }
}

export async function itemCounts(userId: string) {
  const uid = toObjectId(userId);
  const [all, favourites, archived, unread] = await Promise.all([
    ItemModel.countDocuments({ userId: uid, isArchived: false }),
    ItemModel.countDocuments({ userId: uid, isArchived: false, isFavourite: true }),
    ItemModel.countDocuments({ userId: uid, isArchived: true }),
    ItemModel.countDocuments({ userId: uid, isArchived: false, isRead: false }),
  ]);
  return { all, favourites, archived, unread };
}

/** Reader view: sanitised article HTML (stored at processing time) plus plain text fallback. */
export async function getReader(userId: string, id: string) {
  const item = await loadItem(id, userId, 'viewer');
  const full = await ItemModel.findById(item._id, { content: 1, contentHtml: 1 }).select('+contentHtml').lean();
  return {
    contentHtml: full?.contentHtml ?? null,
    content: full?.content ?? '',
    readingProgress: item.readingProgress ?? 0,
    timeSpentSec: item.timeSpentSec ?? 0,
  };
}

const FINISHED_AT = 0.95;

/** Saves scroll position + reading time; reaching the end marks the item read. Viewers' progress isn't stored. */
export async function recordProgress(userId: string, id: string, progress: number, seconds: number) {
  const item = await loadItem(id, userId, 'viewer');
  const canWrite = String(item.userId) === userId || (await loadItem(id, userId, 'editor').then(() => true, () => false));
  if (!canWrite) return { readingProgress: item.readingProgress ?? 0, isRead: item.isRead };

  const $set: Record<string, unknown> = { readingProgress: progress };
  const finished = progress >= FINISHED_AT && !item.isRead;
  if (finished) Object.assign($set, { isRead: true, readAt: new Date() });
  await ItemModel.updateOne({ _id: item._id }, { $set, $inc: { timeSpentSec: seconds } });
  if (finished) announce(item, 'updated');
  return { readingProgress: progress, isRead: item.isRead || finished };
}
