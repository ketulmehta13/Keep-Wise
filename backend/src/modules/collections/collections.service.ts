import type { PipelineStage, Types } from 'mongoose';
import { CollectionModel, type Collection, type CollectionRole } from './collection.model';
import { requireCollectionRole, roleOf } from './access';
import { ItemModel } from '../items/item.model';
import { logActivity } from '../activity/activity.service';
import { toObjectId } from '../../utils/objectId';
import { ApiError } from '../../utils/ApiError';
import { emitCollectionChanged } from '../../realtime';
import type { CreateCollectionInput, UpdateCollectionInput } from './collections.schema';

type CollectionLike = Collection & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };

export function toCollectionDTO(c: CollectionLike, userId: string, itemCount = 0, coverImages: string[] = []) {
  return {
    id: String(c._id),
    name: c.name,
    description: c.description ?? '',
    emoji: c.emoji ?? null,
    color: c.color ?? null,
    coverItemId: c.coverItemId ? String(c.coverItemId) : null,
    /** Up to four images for the cover: the chosen item's, or the newest ones. */
    coverImages,
    ownerId: String(c.ownerId),
    role: roleOf(c, userId) as CollectionRole,
    memberCount: c.members.length,
    isPublic: c.isPublic,
    slug: c.slug ?? null,
    itemCount,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

export type CollectionDTO = ReturnType<typeof toCollectionDTO>;

async function countItems(ids: Types.ObjectId[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await ItemModel.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { collectionId: { $in: ids }, isArchived: false } },
    { $group: { _id: '$collectionId', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.count]));
}

const MOSAIC = 4;
const imageOf = { $cond: [{ $eq: ['$type', 'image'] }, '$file.url', '$meta.coverImage'] };
const hasImage: Record<string, unknown> = {
  isArchived: false,
  isPrivate: { $ne: true },
  $or: [{ 'meta.coverImage': { $type: 'string', $ne: '' } }, { type: 'image', 'file.url': { $type: 'string' } }],
};

/** Cover images per collection: the chosen cover item's image, else the newest few with images. */
async function coverImages(collections: Array<{ _id: Types.ObjectId; coverItemId?: Types.ObjectId | null }>): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!collections.length) return out;
  const picked = collections.filter((c) => c.coverItemId);
  if (picked.length) {
    const items = await ItemModel.find(
      { _id: { $in: picked.map((c) => c.coverItemId!) }, collectionId: { $in: picked.map((c) => c._id) }, ...hasImage },
      { type: 1, 'file.url': 1, 'meta.coverImage': 1, collectionId: 1 },
    ).lean();
    for (const item of items) {
      const src = item.type === 'image' ? item.file?.url : item.meta?.coverImage;
      if (src) out.set(String(item.collectionId), [src]);
    }
  }
  const rest = collections.filter((c) => !out.has(String(c._id)));
  if (rest.length) {
    const pipeline: PipelineStage[] = [
      { $match: { collectionId: { $in: rest.map((c) => c._id) }, ...hasImage } },
      { $group: { _id: '$collectionId', images: { $topN: { n: MOSAIC, sortBy: { createdAt: -1, _id: -1 }, output: imageOf } } } },
    ];
    const rows = await ItemModel.aggregate<{ _id: Types.ObjectId; images: Array<string | null> }>(pipeline);
    for (const r of rows) out.set(String(r._id), r.images.filter((s): s is string => !!s));
  }
  return out;
}

async function decorate(c: CollectionLike, userId: string): Promise<CollectionDTO> {
  const [counts, covers] = await Promise.all([countItems([c._id]), coverImages([c])]);
  return toCollectionDTO(c, userId, counts.get(String(c._id)) ?? 0, covers.get(String(c._id)) ?? []);
}

export async function listCollections(userId: string): Promise<CollectionDTO[]> {
  const collections = await CollectionModel.find({ 'members.userId': toObjectId(userId) })
    .collation({ locale: 'en', strength: 2 })
    .sort({ name: 1 })
    .lean();
  const [counts, covers] = await Promise.all([countItems(collections.map((c) => c._id)), coverImages(collections)]);
  return collections.map((c) => toCollectionDTO(c, userId, counts.get(String(c._id)) ?? 0, covers.get(String(c._id)) ?? []));
}

export async function createCollection(userId: string, input: CreateCollectionInput): Promise<CollectionDTO> {
  const collection = await CollectionModel.create({
    ...input,
    ownerId: userId,
    members: [{ userId, role: 'owner' }],
  });
  logActivity({ userId, action: 'collection.created', entityType: 'collection', entityId: collection._id });
  return toCollectionDTO(collection.toObject(), userId, 0);
}

export async function getCollection(userId: string, id: string): Promise<CollectionDTO> {
  const { collection } = await requireCollectionRole(id, userId, 'viewer');
  return decorate(collection.toObject(), userId);
}

export async function updateCollection(userId: string, id: string, input: UpdateCollectionInput): Promise<CollectionDTO> {
  const { collection } = await requireCollectionRole(id, userId, 'editor');
  const { emoji, color, coverItemId, ...rest } = input;
  collection.set(rest);
  if (emoji !== undefined) collection.set('emoji', emoji || undefined);
  if (color !== undefined) collection.set('color', color || undefined);
  if (coverItemId !== undefined) {
    if (coverItemId) {
      const inCollection = await ItemModel.exists({ _id: toObjectId(coverItemId), collectionId: collection._id, ...hasImage });
      if (!inCollection) throw ApiError.badRequest('Pick an item with an image from this collection');
    }
    collection.set('coverItemId', coverItemId ? toObjectId(coverItemId) : undefined);
  }
  await collection.save();
  emitCollectionChanged(String(collection._id));
  return decorate(collection.toObject(), userId);
}

/** Deletes the collection; its items are kept and moved back to the unsorted library. */
export async function deleteCollection(userId: string, id: string): Promise<void> {
  const { collection } = await requireCollectionRole(id, userId, 'owner');
  await ItemModel.updateMany({ collectionId: collection._id }, { $set: { collectionId: null } });
  await collection.deleteOne();
  emitCollectionChanged(String(collection._id), collection.members.map((m) => String(m.userId)));
  logActivity({ userId, action: 'collection.deleted', entityType: 'collection', entityId: collection._id });
}
