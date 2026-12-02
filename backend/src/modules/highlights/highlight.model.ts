import { Schema, model, type InferSchemaType } from 'mongoose';

export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink', 'orange'] as const;

const highlightSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    itemId: { type: Schema.Types.ObjectId, ref: 'Item', required: true },
    text: { type: String, required: true, maxlength: 5000 },
    note: { type: String, maxlength: 5000, default: '' },
    color: { type: String, enum: HIGHLIGHT_COLORS, default: 'yellow' },
    /** W3C-style text-quote selector (+ offsets as a hint), robust to small layout changes. */
    selector: {
      exact: { type: String, required: true, maxlength: 5000 },
      prefix: { type: String, maxlength: 64, default: '' },
      suffix: { type: String, maxlength: 64, default: '' },
      start: { type: Number, min: 0 },
      end: { type: Number, min: 0 },
    },
  },
  { timestamps: true },
);

highlightSchema.index({ itemId: 1, userId: 1, createdAt: 1 });
highlightSchema.index({ userId: 1, createdAt: -1 });

export type Highlight = InferSchemaType<typeof highlightSchema>;
export const HighlightModel = model('Highlight', highlightSchema);

export function toHighlightDTO(h: Highlight & { _id: unknown }) {
  return {
    id: String(h._id),
    itemId: String(h.itemId),
    text: h.text,
    note: h.note ?? '',
    color: h.color,
    selector: {
      exact: h.selector?.exact ?? h.text,
      prefix: h.selector?.prefix ?? '',
      suffix: h.selector?.suffix ?? '',
      start: h.selector?.start ?? null,
      end: h.selector?.end ?? null,
    },
    createdAt: h.createdAt,
    updatedAt: h.updatedAt,
  };
}
