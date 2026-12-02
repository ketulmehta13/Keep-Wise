import { Schema, model, type InferSchemaType } from 'mongoose';

const { ObjectId } = Schema.Types;

const activitySchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    action: { type: String, required: true, maxlength: 60 }, // e.g. "item.created"
    entityType: { type: String, enum: ['item', 'collection', 'tag', 'user'], required: true },
    entityId: { type: ObjectId },
    collectionId: { type: ObjectId, ref: 'Collection' },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

activitySchema.index({ userId: 1, createdAt: -1 });
activitySchema.index({ collectionId: 1, createdAt: -1 }, { sparse: true });
activitySchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

export type Activity = InferSchemaType<typeof activitySchema>;
export const ActivityModel = model('ActivityLog', activitySchema);
