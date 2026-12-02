import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Per-user tag metadata (colour, AI origin). Items store tag names directly for
 * fast filtering; counts are computed from items so they can't drift.
 */
const tagSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, lowercase: true, trim: true, maxlength: 40 },
    color: { type: String, match: /^#[0-9a-f]{6}$/i },
    isAI: { type: Boolean, default: false },
  },
  { timestamps: true },
);

tagSchema.index({ userId: 1, name: 1 }, { unique: true });

export type Tag = InferSchemaType<typeof tagSchema>;
export const TagModel = model('Tag', tagSchema);

export const MAX_TAGS_PER_ITEM = 20;

/** "#React Hooks " → "react-hooks". Deduplicates and caps the list. */
export function normalizeTags(tags: string[] | undefined): string[] {
  const out = new Set<string>();
  for (const raw of tags ?? []) {
    const tag = raw
      .trim()
      .replace(/^#+/, '')
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^\p{L}\p{N}\-_.+]/gu, '')
      .slice(0, 40);
    if (tag) out.add(tag);
    if (out.size >= MAX_TAGS_PER_ITEM) break;
  }
  return [...out];
}
