import path from 'node:path';
import { Types, type PipelineStage, type QueryFilter } from 'mongoose';
import { ItemModel, toItemDTO, type Item, type ItemDTO, type ItemDoc } from './item.model';
import { CollectionModel, type CollectionRole } from '../collections/collection.model';
import { collectionIdsWithRole, hasRole, requireCollectionRole, roleOf } from '../collections/access';
import { ensureTags } from '../tags/tags.service';
import { markStep } from '../onboarding/onboarding.service';
import { normalizeTags } from '../tags/tag.model';
import { logActivity } from '../activity/activity.service';
import { aiActive, enqueueItem } from '../../jobs';
import { aiAllowedForItem, aiEnabledForUser } from '../../services/ai/policy';
import { decryptJson, encryptJson } from '../../utils/crypto';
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
import { moveToTrash } from '../trash/trash.service';
import { ALLOWED_UPLOADS, sniffMime } from '../../utils/fileType';
import { classifyInput, hostnameOf, normalizeUrl } from '../../utils/url';
import { decodeCursor, decodeKeyCursor, encodeCursor, encodeKeyCursor } from '../../utils/pagination';
import { toObjectId } from '../../utils/objectId';
import { ApiError } from '../../utils/ApiError';
import type { BulkInput, CreateItemInput, ListItemsQuery, UpdateItemInput, UploadFields } from './items.schema';

type Dtoable = Parameters<typeof toItemDTO>[0];
interface PrivateBody {
  content: string;
  note: string;
}

/** Decrypts a private note's body (content + personal note). */
function readPrivate(item: { _id: unknown; secret?: string | null }): PrivateBody {
  return item.secret ? decryptJson<PrivateBody>(item.secret, String(item._id)) : { content: '', note: '' };
}

/** Encrypts the body into `secret` and blanks the plaintext fields (and the text index with them). */
function writePrivate(item: ItemDoc, body: PrivateBody): void {
  item.set('secret', encryptJson(body, String(item._id)));
  item.content = '';
  item.note = '';
}

const dto = (doc: ItemDoc | Dtoable, withContent = false): ItemDTO => {
  const plain = ('toObject' in doc ? doc.toObject() : doc) as Dtoable & { secret?: string };
  const out = toItemDTO(plain, { withContent });
  // Private notes are only decrypted for detail views of an item the caller may open.
  if (plain.isPrivate && withContent) Object.assign(out, readPrivate(plain));
  return out;
};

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
  const item = await ItemModel.findById(id).select('+secret');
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
  if (input.isPrivate) {
    if (parsed.type !== 'note') throw ApiError.badRequest('Only notes can be private');
    if (input.collectionId) throw ApiError.badRequest('Private notes can’t be added to collections');
  }
  const _id = new Types.ObjectId();
  const base = {
    _id,
    userId: toObjectId(userId),
    collectionId: input.collectionId ? toObjectId(input.collectionId) : null,
    tags,
    note: input.note ?? '',
    source: input.source ?? 'web',
  };

  let fields: Partial<Item>;
  if (parsed.type === 'note' && input.isPrivate) {
    fields = {
      type: 'note',
      title: input.title || titleFromText(parsed.text),
      isPrivate: true,
      secret: encryptJson({ content: parsed.text, note: input.note ?? '' } satisfies PrivateBody, String(_id)),
      content: '',
      note: '',
      status: 'ready',
      aiStatus: 'skipped',
    } as Partial<Item>;
  } else if (parsed.type === 'note') {
    fields = {
      type: 'note',
      title: input.title || titleFromText(parsed.text),
      content: parsed.text,
      status: 'ready', // nothing to fetch; goes straight to AI enrichment
      aiStatus: (await aiEnabledForUser(userId)) ? 'pending' : 'skipped',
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
  if (item.status === 'pending') enqueueItem(String(item._id));
  else if (item.aiStatus === 'pending') enqueueItem(String(item._id), 'enrich');
  logActivity({ userId, action: 'item.created', entityType: 'item', entityId: item._id, collectionId: item.collectionId, meta: { type: item.type } });
  if (item.source !== 'seed') markStep(userId, 'saved');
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
    markStep(userId, 'saved');
    announce(item, 'created');
    return dto(item, true);
  } catch (err) {
    await removeFile(stored);
    throw err;
  }
}

/** At most this many pinned items lead a list. */
const MAX_PINNED = 50;
/** Sorts items without a known reading time after every timed one. */
const UNKNOWN_READ_MIN = 1_000_000;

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
  const textMatch = q.q ? { $text: { $search: q.q } } : {};
  const trim = [
    { $project: { embedding: 0, embeddingModel: 0, contentHtml: 0, _sk: 0 } },
    // Cards only need an excerpt; full article text would bloat every page.
    { $set: { content: { $substrCP: [{ $ifNull: ['$content', ''] }, 0, 600] } } },
  ];

  // Pinned items lead the first page (most recently pinned first); the pages skip them.
  const pinned = q.cursor
    ? []
    : await ItemModel.aggregate<Dtoable>([
        { $match: { $and: [...and, { isPinned: true }], ...textMatch } },
        { $sort: { pinnedAt: -1, _id: -1 } },
        { $limit: MAX_PINNED },
        ...trim,
      ]);

  const sort = q.sort ?? 'newest';
  const match: QueryFilter<Item> = { $and: [...and, { isPinned: { $ne: true } }], ...textMatch };
  let rows: Array<Dtoable & { _id: Types.ObjectId; createdAt: Date; _sk?: string | number }>;

  if (sort === 'newest' || sort === 'oldest') {
    // By date: straight off the (userId, isArchived, createdAt) index.
    const dir = sort === 'newest' ? -1 : 1;
    const after = dir === -1 ? '$lt' : '$gt';
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      if (!c) throw ApiError.badRequest('Invalid cursor');
      (match.$and as QueryFilter<Item>[]).push({ $or: [{ createdAt: { [after]: c.createdAt } }, { createdAt: c.createdAt, _id: { [after]: toObjectId(c.id) } }] });
    }
    rows = await ItemModel.aggregate([{ $match: match }, { $sort: { createdAt: dir, _id: dir } }, { $limit: q.limit + 1 }, ...trim]);
  } else {
    // Title A–Z (case-insensitive) or shortest read first (unknown length last).
    const key = sort === 'title' ? { $toLower: { $ifNull: ['$title', ''] } } : { $ifNull: ['$meta.readingTimeMin', UNKNOWN_READ_MIN] };
    const after: PipelineStage[] = [];
    if (q.cursor) {
      const c = decodeKeyCursor(q.cursor);
      if (!c) throw ApiError.badRequest('Invalid cursor');
      after.push({ $match: { $or: [{ _sk: { $gt: c.value } }, { _sk: c.value, _id: { $gt: toObjectId(c.id) } }] } });
    }
    rows = await ItemModel.aggregate([
      { $match: match },
      { $set: { _sk: key } },
      ...after,
      { $sort: { _sk: 1, _id: 1 } },
      { $limit: q.limit + 1 },
      // Keep the key for the cursor, then drop it in the DTO.
      { $project: { embedding: 0, embeddingModel: 0, contentHtml: 0 } },
      { $set: { content: { $substrCP: [{ $ifNull: ['$content', ''] }, 0, 600] } } },
    ]);
  }

  const hasMore = rows.length > q.limit;
  const page = hasMore ? rows.slice(0, q.limit) : rows;
  const last = page[page.length - 1];
  let nextCursor: string | null = null;
  if (hasMore && last) {
    nextCursor = sort === 'newest' || sort === 'oldest' ? encodeCursor(last.createdAt, String(last._id)) : encodeKeyCursor(last._sk ?? '', String(last._id));
  }
  return { items: [...pinned, ...page].map((r) => dto(r as Dtoable)), nextCursor };
}

export async function getItem(userId: string, id: string): Promise<ItemDTO> {
  return dto(await loadItem(id, userId, 'viewer'), true);
}

export async function updateItem(userId: string, id: string, patch: UpdateItemInput): Promise<ItemDTO> {
  const item = await loadItem(id, userId, 'editor');
  const previousCollection = item.collectionId ? String(item.collectionId) : null;
  const wasPrivate = Boolean(item.isPrivate);
  if (patch.isPrivate !== undefined && patch.isPrivate !== wasPrivate) {
    if (item.type !== 'note') throw ApiError.badRequest('Only notes can be private');
    if (String(item.userId) !== userId) throw ApiError.forbidden('Only the owner can change whether a note is private');
  }
  const willBePrivate = patch.isPrivate ?? wasPrivate;

  if (patch.collectionId !== undefined) {
    const current = item.collectionId ? String(item.collectionId) : null;
    if (current !== patch.collectionId) {
      if (willBePrivate && patch.collectionId) throw ApiError.badRequest('Private notes can’t be added to collections');
      await assertCanFile(patch.collectionId, userId);
      item.collectionId = patch.collectionId ? toObjectId(patch.collectionId) : null;
    }
  }
  if (willBePrivate && item.collectionId) throw ApiError.badRequest('Remove the note from its collection before making it private');
  if (patch.content !== undefined && item.type !== 'note') throw ApiError.badRequest('Only notes can be edited directly');

  // Current plaintext body, wherever it lives today.
  const body: PrivateBody = wasPrivate ? readPrivate(item) : { content: item.content ?? '', note: item.note ?? '' };
  if (patch.content !== undefined) body.content = patch.content;
  if (patch.note !== undefined) body.note = patch.note;
  if (patch.title !== undefined) {
    item.title = patch.title || (item.type === 'note' ? titleFromText(body.content) : item.title);
  }
  if (willBePrivate) {
    writePrivate(item, body);
    if (!wasPrivate) {
      // Remove everything derived from the plaintext.
      item.isPrivate = true;
      item.summary = undefined;
      item.aiStatus = 'skipped';
      item.set('embedding', undefined);
      item.set('embeddingModel', undefined);
      item.set('aiSuggestion', undefined);
    }
  } else {
    item.content = body.content;
    item.note = body.note;
    if (wasPrivate) {
      item.isPrivate = false;
      item.set('secret', undefined);
    }
  }
  if (patch.tags !== undefined) {
    item.tags = normalizeTags(patch.tags);
    await ensureTags(userId, item.tags);
  }
  if (patch.isFavourite !== undefined) item.isFavourite = patch.isFavourite;
  if (patch.isArchived !== undefined) item.isArchived = patch.isArchived;
  if (patch.isPinned !== undefined && patch.isPinned !== item.isPinned) {
    item.isPinned = patch.isPinned;
    item.set('pinnedAt', patch.isPinned ? new Date() : undefined);
  }
  if (patch.remindAt !== undefined) {
    // A new time is a new reminder: it should be emailed again.
    item.set('remindAt', patch.remindAt ?? undefined);
    item.set('reminderSentAt', undefined);
  }
  if (patch.isRead !== undefined && patch.isRead !== item.isRead) {
    item.isRead = patch.isRead;
    item.readAt = patch.isRead ? new Date() : undefined;
  }
  if (patch.readingProgress !== undefined) item.readingProgress = patch.readingProgress;

  await item.save();
  announce(item, 'updated', [previousCollection]);
  if (wasPrivate && !item.isPrivate && (await aiAllowedForItem(item))) {
    // Back to normal: summarise, tag and embed it like any other note.
    item.aiStatus = 'pending';
    await item.save();
    enqueueItem(String(item._id), 'enrich');
  } else if ((patch.content !== undefined || patch.title !== undefined || patch.note !== undefined) && getEmbedder() && (await aiAllowedForItem(item))) {
    // Keep semantic search in sync with what the user wrote.
    enqueueItem(String(item._id), 'embed');
  }
  return dto(item, true);
}

/** Re-runs the processing pipeline, e.g. after a failure or when a page has changed. */
export async function reprocessItem(userId: string, id: string): Promise<ItemDTO> {
  const item = await loadItem(id, userId, 'editor');
  // Notes have nothing to fetch, and a ready item whose summary is pending or failed only
  // needs the AI step again: re-run enrichment, not the whole pipeline.
  const aiOnly = item.type === 'note' || (item.status === 'ready' && (item.aiStatus === 'pending' || item.aiStatus === 'failed'));
  if (aiOnly) {
    if (!aiActive()) throw ApiError.badRequest('AI is not configured');
    if (item.isPrivate) throw ApiError.badRequest('Private notes aren’t processed by AI');
    if (!(await aiEnabledForUser(String(item.userId)))) throw ApiError.badRequest('AI is turned off in Settings');
    item.aiStatus = 'pending';
    item.aiError = undefined;
    item.aiRetryAt = undefined;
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

/** Moves an item to the Trash (restorable for TRASH_DAYS; its file is kept until then). */
export async function deleteItem(userId: string, id: string): Promise<void> {
  const item = await loadItem(id, userId, 'editor');
  await moveToTrash([item._id], userId);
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

  const apply = async (update: Record<string, unknown>, extra: QueryFilter<Item> = {}) => {
    const res = await ItemModel.updateMany({ ...filter, ...extra }, update);
    emitLibraryChanged(userId, [...editable.map(String), ...(input.action === 'move' && input.collectionId ? [input.collectionId] : [])]);
    return { matched: res.matchedCount, modified: res.modifiedCount };
  };

  switch (input.action) {
    case 'move':
      await assertCanFile(input.collectionId, userId);
      // Private notes stay out of collections.
      return apply({ $set: { collectionId: input.collectionId ? toObjectId(input.collectionId) : null } }, input.collectionId ? { isPrivate: { $ne: true } } : {});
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
      const doomed = await ItemModel.find(filter, { _id: 1 }).lean();
      const moved = await moveToTrash(doomed.map((d) => d._id), userId);
      logActivity({ userId, action: 'item.bulkDeleted', entityType: 'item', meta: { count: moved } });
      emitLibraryChanged(userId, editable.map(String));
      return { matched: doomed.length, modified: moved };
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
    contentHtml: item.isPrivate ? null : (full?.contentHtml ?? null),
    content: item.isPrivate ? readPrivate(item).content : (full?.content ?? ''),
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
