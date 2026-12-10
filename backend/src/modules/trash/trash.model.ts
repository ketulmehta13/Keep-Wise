import { Schema, model, type InferSchemaType } from 'mongoose';

/** How long a deleted item can be restored before it (and its uploaded file) is gone for good. */
export const TRASH_DAYS = 30;

/**
 * A deleted item, waiting `TRASH_DAYS` in case it's wanted back. The whole item document
 * (text, encrypted note, embedding…) and its highlights are kept verbatim in `doc` and
 * `highlights`, so a restore puts back exactly what was there under the same id. Keeping
 * them out of the items collection means no list, search, review or digest can see them.
 */
const trashSchema = new Schema(
  {
    /** The item's owner: it's in their Trash. */
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    /** Who deleted it (an editor of a shared collection may differ from the owner); they see it too. */
    deletedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    itemId: { type: Schema.Types.ObjectId, required: true },
    title: { type: String, default: '' },
    type: { type: String, required: true },
    url: { type: String },
    siteName: { type: String },
    hasFile: { type: Boolean, default: false },
    highlightCount: { type: Number, default: 0 },
    doc: { type: Schema.Types.Mixed, required: true },
    highlights: { type: [Schema.Types.Mixed], default: [] },
    deletedAt: { type: Date, default: Date.now },
    purgeAt: { type: Date, required: true },
  },
  { minimize: false, collection: 'trash' },
);

trashSchema.index({ itemId: 1 }, { unique: true });
trashSchema.index({ userId: 1, deletedAt: -1 });
trashSchema.index({ deletedBy: 1, deletedAt: -1 });
trashSchema.index({ purgeAt: 1 });

export type TrashEntry = InferSchemaType<typeof trashSchema>;
export const TrashModel = model('Trash', trashSchema);
