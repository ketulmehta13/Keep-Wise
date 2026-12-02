import { Schema, model, type InferSchemaType } from 'mongoose';

export const REPORT_REASONS = ['spam', 'abuse', 'illegal', 'copyright', 'other'] as const;

/** A user's report of a public collection; reviewed on the admin dashboard. */
const reportSchema = new Schema(
  {
    collectionId: { type: Schema.Types.ObjectId, ref: 'Collection', required: true },
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, maxlength: 1000, default: '' },
    status: { type: String, enum: ['open', 'dismissed', 'actioned'], default: 'open' },
  },
  { timestamps: true },
);

reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ collectionId: 1, reporterId: 1 }, { unique: true });

export type Report = InferSchemaType<typeof reportSchema>;
export const ReportModel = model('Report', reportSchema);
