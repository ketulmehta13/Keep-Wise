import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Append-only record of privileged access: every admin API request, role changes and
 * account actions taken by someone other than the account owner. Users can see entries
 * that concern their own account (Settings → Privacy).
 */
const auditSchema = new Schema(
  {
    /** null for system actions (e.g. the make-admin script). */
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, enum: ['user', 'admin', 'system'], required: true },
    action: { type: String, required: true, maxlength: 120 },
    /** The account whose data or status was touched, if any. */
    targetUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    method: { type: String, maxlength: 10 },
    path: { type: String, maxlength: 300 },
    status: { type: Number },
    ip: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 300 },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditSchema.index({ targetUserId: 1, createdAt: -1 });
auditSchema.index({ actorId: 1, createdAt: -1 });
// Newest-first listing + 13-month retention.
auditSchema.index({ createdAt: -1 }, { expireAfterSeconds: 60 * 60 * 24 * 400, name: 'audit_ttl' });

export type AuditEntry = InferSchemaType<typeof auditSchema>;
export const AuditModel = model('AuditLog', auditSchema);
