import { TagModel, normalizeTags } from './tag.model';
import { ItemModel } from '../items/item.model';
import { ApiError } from '../../utils/ApiError';
import { toObjectId } from '../../utils/objectId';

/** Upserts tag metadata docs for names that don't exist yet. */
export async function ensureTags(userId: string, names: string[], isAI = false): Promise<void> {
  if (!names.length) return;
  await TagModel.bulkWrite(
    names.map((name) => ({
      updateOne: {
        filter: { userId: toObjectId(userId), name },
        update: { $setOnInsert: { userId: toObjectId(userId), name, isAI } },
        upsert: true,
      },
    })),
    { ordered: false },
  );
}

export interface TagDTO {
  name: string;
  count: number;
  color: string | null;
  isAI: boolean;
}

/** Tags with item counts (computed from items, so they can't drift). Unused tags are omitted. */
export async function listTags(userId: string): Promise<TagDTO[]> {
  const [counts, meta] = await Promise.all([
    ItemModel.aggregate<{ _id: string; count: number }>([
      { $match: { userId: toObjectId(userId) } },
      { $unwind: '$tags' },
      { $group: { _id: '$tags', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 1000 },
    ]),
    TagModel.find({ userId }).lean(),
  ]);
  const byName = new Map(meta.map((t) => [t.name, t]));
  return counts.map((c) => ({
    name: c._id,
    count: c.count,
    color: byName.get(c._id)?.color ?? null,
    isAI: byName.get(c._id)?.isAI ?? false,
  }));
}

/** Renames a tag on every item; merges into the target if it already exists. */
export async function renameTag(userId: string, from: string, toRaw: string): Promise<string> {
  const [source] = normalizeTags([from]);
  const [target] = normalizeTags([toRaw]);
  if (!source || !target) throw ApiError.badRequest('Invalid tag name');
  if (source === target) return target;

  const uid = toObjectId(userId);
  // Pipeline update keeps each item's tag list unique after the rename.
  await ItemModel.collection.updateMany({ userId: uid, tags: source }, [
    { $set: { tags: { $setUnion: [{ $setDifference: ['$tags', [source]] }, [target]] } } },
  ]);

  const existing = await TagModel.exists({ userId: uid, name: target });
  if (existing) await TagModel.deleteOne({ userId: uid, name: source });
  else {
    const renamed = await TagModel.updateOne({ userId: uid, name: source }, { $set: { name: target } });
    if (!renamed.matchedCount) await ensureTags(userId, [target]);
  }
  return target;
}

export async function setTagColor(userId: string, name: string, color: string | null): Promise<void> {
  const [tag] = normalizeTags([name]);
  if (!tag) throw ApiError.badRequest('Invalid tag name');
  const uid = toObjectId(userId);
  await TagModel.updateOne(
    { userId: uid, name: tag },
    color ? { $set: { color }, $setOnInsert: { userId: uid, name: tag } } : { $unset: { color: 1 } },
    { upsert: Boolean(color) },
  );
}

export async function deleteTag(userId: string, name: string): Promise<number> {
  const [tag] = normalizeTags([name]);
  if (!tag) throw ApiError.badRequest('Invalid tag name');
  const uid = toObjectId(userId);
  const res = await ItemModel.updateMany({ userId: uid, tags: tag }, { $pull: { tags: tag } });
  await TagModel.deleteOne({ userId: uid, name: tag });
  return res.modifiedCount;
}
