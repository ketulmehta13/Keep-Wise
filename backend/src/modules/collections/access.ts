import type { Types } from 'mongoose';
import { CollectionModel, type Collection, type CollectionDoc, type CollectionRole } from './collection.model';
import { ApiError } from '../../utils/ApiError';

const RANK: Record<CollectionRole, number> = { viewer: 1, editor: 2, owner: 3 };

type WithMembers = Pick<Collection, 'members'>;

export function roleOf(collection: WithMembers, userId: string): CollectionRole | null {
  const member = collection.members.find((m) => String(m.userId) === userId);
  return (member?.role as CollectionRole | undefined) ?? null;
}

export function hasRole(role: CollectionRole | null, min: CollectionRole): boolean {
  return role !== null && RANK[role] >= RANK[min];
}

/**
 * Loads a collection the user can access with at least `min` role.
 * Non-members get 404 (don't reveal existence); members lacking rights get 403.
 */
export async function requireCollectionRole(
  collectionId: string | Types.ObjectId,
  userId: string,
  min: CollectionRole,
): Promise<{ collection: CollectionDoc; role: CollectionRole }> {
  const collection = await CollectionModel.findById(collectionId);
  const role = collection ? roleOf(collection, userId) : null;
  if (!collection || !role) throw ApiError.notFound('Collection not found');
  if (!hasRole(role, min)) throw ApiError.forbidden(`You need ${min} access to this collection`);
  return { collection, role };
}

/** IDs of collections where the user has at least `min` role. */
export async function collectionIdsWithRole(userId: string, min: CollectionRole): Promise<Types.ObjectId[]> {
  const roles = (Object.keys(RANK) as CollectionRole[]).filter((r) => RANK[r] >= RANK[min]);
  const rows = await CollectionModel.find(
    { members: { $elemMatch: { userId, role: { $in: roles } } } },
    { _id: 1 },
  ).lean();
  return rows.map((r) => r._id);
}
