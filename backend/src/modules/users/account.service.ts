import mongoose from 'mongoose';
import { ItemModel } from '../items/item.model';
import { CollectionModel } from '../collections/collection.model';
import { ReportModel } from '../collections/report.model';
import { HighlightModel } from '../highlights/highlight.model';
import { TagModel } from '../tags/tag.model';
import { SessionModel } from '../auth/session.model';
import { ActivityModel } from '../activity/activity.model';
import { AiUsageModel } from '../ai/aiUsage.model';
import { AuditModel } from '../admin/audit.model';
import { UserModel } from './user.model';
import { removeFile } from '../../services/storage';
import { purgeUserTrash } from '../trash/trash.service';
import { emitCollectionChanged } from '../../realtime';
import { logger } from '../../config/logger';
import { toObjectId } from '../../utils/objectId';

/**
 * Permanently deletes an account and everything it owns: items (with their text,
 * embeddings and encrypted notes), uploaded files, highlights, tags, sessions,
 * activity, reports and owned collections. Shared collections the user only joined are
 * left intact without them; other people's items in the user's collections are kept
 * and simply unfiled. AI usage records are anonymised (kept for cost totals only).
 */
export async function deleteAccount(userId: string): Promise<{ items: number; files: number; collections: number }> {
  const uid = toObjectId(userId);

  // 1. Uploaded files (storage first, so nothing is orphaned if the DB step fails midway).
  const withFiles = await ItemModel.find({ userId: uid, file: { $exists: true } }, { file: 1 }).lean();
  let files = 0;
  for (const item of withFiles) {
    if (!item.file) continue;
    try {
      await removeFile(item.file);
      files += 1;
    } catch (err) {
      logger.warn({ err, itemId: String(item._id) }, 'Account deletion: could not remove a stored file');
    }
  }

  // Deleted items waiting in the user's Trash (and their files).
  await purgeUserTrash(userId);

  // 2. Collections the user owns: delete them; other members' items become unfiled.
  const owned = await CollectionModel.find({ ownerId: uid }, { members: 1 }).lean();
  const ownedIds = owned.map((c) => c._id);
  if (ownedIds.length) {
    await ItemModel.updateMany({ collectionId: { $in: ownedIds }, userId: { $ne: uid } }, { $set: { collectionId: null } });
    await ReportModel.deleteMany({ collectionId: { $in: ownedIds } });
    await CollectionModel.deleteMany({ _id: { $in: ownedIds } });
  }
  // Leave other people's shared collections; drop invites this user sent.
  await CollectionModel.updateMany({ 'members.userId': uid }, { $pull: { members: { userId: uid } } });
  await CollectionModel.updateMany({ 'invites.invitedBy': uid }, { $pull: { invites: { invitedBy: uid } } });

  // 3. Items (embeddings + encrypted notes live on the item) and everything attached to them.
  const itemIds = (await ItemModel.find({ userId: uid }, { _id: 1 }).lean()).map((i) => i._id);
  await HighlightModel.deleteMany({ $or: [{ userId: uid }, { itemId: { $in: itemIds } }] });
  const deletedItems = await ItemModel.deleteMany({ userId: uid });

  // 4. Everything else keyed to the user.
  await Promise.all([
    // Rules saved before the feature was removed (the collection may not exist).
    mongoose.connection.collection('rules').deleteMany({ userId: uid }),
    TagModel.deleteMany({ userId: uid }),
    SessionModel.deleteMany({ userId: uid }),
    ActivityModel.deleteMany({ $or: [{ userId: uid }, { collectionId: { $in: ownedIds } }] }),
    ReportModel.deleteMany({ reporterId: uid }),
    AiUsageModel.updateMany({ userId: uid }, { $unset: { userId: 1, itemId: 1 } }),
  ]);
  await UserModel.deleteOne({ _id: uid });

  // Security record without personal data: the id is meaningless once the account is gone.
  await AuditModel.create({ actorId: null, actorRole: 'user', action: 'account.deleted', targetUserId: uid, meta: { items: deletedItems.deletedCount, files } });
  for (const c of owned) emitCollectionChanged(String(c._id), c.members.map((m) => String(m.userId)).filter((id) => id !== userId));

  return { items: deletedItems.deletedCount, files, collections: ownedIds.length };
}

/** Removes everything AI derived from the user's saves; tags stay (the user may have curated them). */
export async function deleteAiData(userId: string): Promise<number> {
  const res = await ItemModel.updateMany(
    { userId: toObjectId(userId) },
    {
      $unset: { summary: 1, category: 1, embedding: 1, embeddingModel: 1, aiSuggestion: 1, aiError: 1 },
      $set: { aiStatus: 'skipped' },
    },
  );
  return res.modifiedCount;
}

/** Privileged actions that touched this account (admin access, status changes). */
export async function accessLog(userId: string) {
  const rows = await AuditModel.find({ targetUserId: toObjectId(userId) })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return rows.map((r) => {
    const reason = (r.meta as { reason?: unknown } | null | undefined)?.reason;
    return {
      id: String(r._id),
      action: r.action,
      by: r.actorRole === 'admin' ? 'Administrator' : r.actorRole === 'system' ? 'System' : 'You',
      reason: typeof reason === 'string' ? reason : null,
      createdAt: r.createdAt,
    };
  });
}
