import type { Types } from 'mongoose';
import { CollectionModel, type Collection, type CollectionRole } from './collection.model';
import { requireCollectionRole, roleOf } from './access';
import { ItemModel } from '../items/item.model';
import { logActivity } from '../activity/activity.service';
import { toObjectId } from '../../utils/objectId';
import { emitCollectionChanged } from '../../realtime';
import type { CreateCollectionInput, UpdateCollectionInput } from './collections.schema';

type CollectionLike = Collection & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };

export function toCollectionDTO(c: CollectionLike, userId: string, itemCount = 0) {
  return {
    id: String(c._id),
    name: c.name,
    description: c.description ?? '',
    emoji: c.emoji ?? null,
    color: c.color ?? null,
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

export async function listCollections(userId: string): Promise<CollectionDTO[]> {
  const collections = await CollectionModel.find({ 'members.userId': toObjectId(userId) })
    .collation({ locale: 'en', strength: 2 })
    .sort({ name: 1 })
    .lean();
  const counts = await countItems(collections.map((c) => c._id));
  return collections.map((c) => toCollectionDTO(c, userId, counts.get(String(c._id)) ?? 0));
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
  const counts = await countItems([collection._id]);
  return toCollectionDTO(collection.toObject(), userId, counts.get(String(collection._id)) ?? 0);
}

export async function updateCollection(userId: string, id: string, input: UpdateCollectionInput): Promise<CollectionDTO> {
  const { collection } = await requireCollectionRole(id, userId, 'editor');
  const { emoji, color, ...rest } = input;
  collection.set(rest);
  if (emoji !== undefined) collection.set('emoji', emoji || undefined);
  if (color !== undefined) collection.set('color', color || undefined);
  await collection.save();
  emitCollectionChanged(String(collection._id));
  const counts = await countItems([collection._id]);
  return toCollectionDTO(collection.toObject(), userId, counts.get(String(collection._id)) ?? 0);
}

/** Deletes the collection; its items are kept and moved back to the unsorted library. */
export async function deleteCollection(userId: string, id: string): Promise<void> {
  const { collection } = await requireCollectionRole(id, userId, 'owner');
  await ItemModel.updateMany({ collectionId: collection._id }, { $set: { collectionId: null } });
  await collection.deleteOne();
  emitCollectionChanged(String(collection._id), collection.members.map((m) => String(m.userId)));
  logActivity({ userId, action: 'collection.deleted', entityType: 'collection', entityId: collection._id });
}
