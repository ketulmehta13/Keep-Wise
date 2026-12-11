import { Schema, model } from 'mongoose';

const { ObjectId, Mixed } = Schema.Types;

/** The live copy of each editable block (footer, announcement…). */
const siteContentSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    data: { type: Mixed, required: true },
    version: { type: Number, required: true, min: 1 },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'site_content', minimize: false },
);

/** Every saved version, for History and Restore. */
const siteContentVersionSchema = new Schema(
  {
    key: { type: String, required: true },
    version: { type: Number, required: true },
    data: { type: Mixed, required: true },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'site_content_versions', minimize: false },
);
siteContentVersionSchema.index({ key: 1, version: -1 }, { unique: true });

export const SiteContentModel = model('SiteContent', siteContentSchema);
export const SiteContentVersionModel = model('SiteContentVersion', siteContentVersionSchema);
