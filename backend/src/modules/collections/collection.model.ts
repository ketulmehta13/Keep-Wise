import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const COLLECTION_ROLES = ['owner', 'editor', 'viewer'] as const;
export type CollectionRole = (typeof COLLECTION_ROLES)[number];

const { ObjectId } = Schema.Types;

const memberSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    role: { type: String, enum: COLLECTION_ROLES, required: true },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const inviteSchema = new Schema(
  {
    email: { type: String, lowercase: true, trim: true, required: true },
    role: { type: String, enum: ['editor', 'viewer'], required: true },
    tokenHash: { type: String, required: true },
    invitedBy: { type: ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
  },
  { _id: true, timestamps: { createdAt: true, updatedAt: false } },
);

const collectionSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    emoji: { type: String, maxlength: 16 },
    color: { type: String, match: /^#[0-9a-f]{6}$/i },
    /** Item whose image is the cover; without one the cover is a mosaic of recent images. */
    coverItemId: { type: ObjectId, ref: 'Item' },
    ownerId: { type: ObjectId, ref: 'User', required: true },
    /** Includes the owner. Sharing (Phase 5) adds editors/viewers here. */
    members: { type: [memberSchema], default: [] },
    invites: { type: [inviteSchema], default: [] },
    inviteLink: {
      tokenHash: String,
      role: { type: String, enum: ['editor', 'viewer'] },
      enabled: { type: Boolean, default: false },
    },
    isPublic: { type: Boolean, default: false },
    slug: { type: String, lowercase: true, trim: true },
    isAiSuggested: { type: Boolean, default: false },
  },
  { timestamps: true },
);

collectionSchema.index({ 'members.userId': 1, name: 1 });
collectionSchema.index({ ownerId: 1 });
collectionSchema.index({ slug: 1 }, { unique: true, partialFilterExpression: { slug: { $type: 'string' } } });
collectionSchema.index({ 'invites.tokenHash': 1 }, { sparse: true });

export type Collection = InferSchemaType<typeof collectionSchema>;
export type CollectionDoc = HydratedDocument<Collection>;
export const CollectionModel = model('Collection', collectionSchema);
