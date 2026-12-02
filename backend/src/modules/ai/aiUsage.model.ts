import { Schema, model, type InferSchemaType } from 'mongoose';

const { ObjectId } = Schema.Types;

/** One row per AI call — powers cost/usage tracking on the admin dashboard. */
const aiUsageSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User' },
    itemId: { type: ObjectId, ref: 'Item' },
    feature: { type: String, enum: ['enrich', 'embed', 'search', 'chat', 'digest', 'cluster'], required: true },
    provider: { type: String, required: true },
    model: { type: String, required: true },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    cacheReadTokens: { type: Number, default: 0 },
    cacheWriteTokens: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    latencyMs: { type: Number, default: 0 },
    success: { type: Boolean, default: true },
    error: { type: String, maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

aiUsageSchema.index({ createdAt: -1 });
aiUsageSchema.index({ userId: 1, createdAt: -1 });
aiUsageSchema.index({ feature: 1, createdAt: -1 });

export type AiUsage = InferSchemaType<typeof aiUsageSchema>;
export const AiUsageModel = model('AIUsageLog', aiUsageSchema);
