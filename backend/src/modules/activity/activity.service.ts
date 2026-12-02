import type { Types } from 'mongoose';
import { ActivityModel } from './activity.model';
import { logger } from '../../config/logger';

interface ActivityInput {
  userId: string;
  action: string;
  entityType: 'item' | 'collection' | 'tag' | 'user';
  entityId?: string | Types.ObjectId;
  collectionId?: string | Types.ObjectId | null;
  meta?: Record<string, unknown>;
}

/** Fire-and-forget: activity logging must never fail the user's request. */
export function logActivity(input: ActivityInput): void {
  ActivityModel.create({ ...input, collectionId: input.collectionId ?? undefined }).catch((err) =>
    logger.warn({ err, action: input.action }, 'Failed to write activity log'),
  );
}
