import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const ITEM_TYPES = ['link', 'note', 'image', 'pdf', 'youtube'] as const;
export const ITEM_STATUSES = ['pending', 'processing', 'ready', 'failed'] as const;
export const ITEM_SOURCES = ['web', 'extension', 'share', 'import', 'api', 'seed'] as const;
export const LINK_HEALTH = ['unknown', 'ok', 'dead'] as const;

export type ItemType = (typeof ITEM_TYPES)[number];
export type ItemStatus = (typeof ITEM_STATUSES)[number];

const { ObjectId } = Schema.Types;

const metaSchema = new Schema(
  {
    siteName: String,
    favicon: String,
    coverImage: String,
    author: String,
    publishedAt: Date,
    readingTimeMin: Number,
    wordCount: Number,
    pageCount: Number,
    lang: String,
    youtube: {
      videoId: String,
      channel: String,
      durationSec: Number,
    },
  },
  { _id: false },
);

const fileSchema = new Schema(
  {
    url: { type: String, required: true },
    key: { type: String, required: true },
    provider: { type: String, enum: ['local', 'cloudinary'], required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    originalName: { type: String, maxlength: 255 },
  },
  { _id: false },
);

const itemSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    collectionId: { type: ObjectId, ref: 'Collection', default: null },
    type: { type: String, enum: ITEM_TYPES, required: true },

    url: { type: String, maxlength: 2048 },
    normalizedUrl: { type: String, maxlength: 2048 },
    title: { type: String, trim: true, maxlength: 500, default: '' },
    description: { type: String, maxlength: 2000 },
    /** Plain text: note body, extracted article/OCR/PDF text or transcript. */
    content: { type: String, default: '' },
    /** Sanitised readable HTML for the reader view (Phase 3+). */
    contentHtml: { type: String, select: false },
    note: { type: String, maxlength: 20_000, default: '' },
    /**
     * Private notes: `content` and `note` are stored only here, AES-256-GCM encrypted
     * (see utils/crypto). Private items never join collections, AI or search embeddings.
     */
    isPrivate: { type: Boolean, default: false },
    secret: { type: String, select: false },

    summary: { type: String, maxlength: 2000 },
    tags: { type: [String], default: [] },
    category: { type: String, maxlength: 60 },
    embedding: { type: [Number], select: false },
    embeddingModel: { type: String, select: false },
    contentHash: { type: String },

    status: { type: String, enum: ITEM_STATUSES, default: 'pending' },
    processingError: { type: String, maxlength: 500 },
    /** AI enrichment (summary / tags / category / embedding) runs after processing. */
    aiStatus: { type: String, enum: ['none', 'pending', 'done', 'failed', 'skipped'], default: 'none' },
    aiError: { type: String, maxlength: 300 },
    /** Set while enrichment waits: the daily AI limit was reached, or the provider was down. */
    aiRetryAt: { type: Date },
    /** Hash of what the AI last read; unchanged items are never summarised twice. */
    aiInputHash: { type: String, select: false },

    meta: { type: metaSchema, default: () => ({}) },
    file: { type: fileSchema },

    isRead: { type: Boolean, default: false },
    readAt: { type: Date },
    isFavourite: { type: Boolean, default: false },
    isArchived: { type: Boolean, default: false },
    /** Pinned items sit at the top of every list they appear in, most recently pinned first. */
    isPinned: { type: Boolean, default: false },
    pinnedAt: { type: Date },
    /** "Remind me": when to bring the item back; reminderSentAt marks the email as sent. */
    remindAt: { type: Date },
    reminderSentAt: { type: Date },
    readingProgress: { type: Number, min: 0, max: 1, default: 0 },
    timeSpentSec: { type: Number, min: 0, default: 0 },

    linkHealth: {
      status: { type: String, enum: LINK_HEALTH, default: 'unknown' },
      httpStatus: Number,
      lastCheckedAt: Date,
      failCount: { type: Number, default: 0 },
    },
    highlightCount: { type: Number, default: 0 },
    aiSuggestion: {
      collectionId: { type: ObjectId, ref: 'Collection' },
      confidence: Number,
      dismissed: { type: Boolean, default: false },
    },
    resurface: {
      nextAt: Date,
      lastShownAt: Date,
      timesShown: { type: Number, default: 0 },
    },
    source: { type: String, enum: ITEM_SOURCES, default: 'web' },
  },
  { timestamps: true },
);

// List views: newest first, scoped by owner / collection / archive state.
itemSchema.index({ userId: 1, isArchived: 1, createdAt: -1, _id: -1 });
itemSchema.index({ collectionId: 1, createdAt: -1, _id: -1 });
itemSchema.index({ userId: 1, tags: 1 });
itemSchema.index({ userId: 1, type: 1, createdAt: -1 });
itemSchema.index({ userId: 1, isFavourite: 1, createdAt: -1 });
itemSchema.index({ userId: 1, pinnedAt: -1 }, { partialFilterExpression: { isPinned: true } });
itemSchema.index({ userId: 1, remindAt: 1 }, { partialFilterExpression: { remindAt: { $exists: true } } });
itemSchema.index({ remindAt: 1 }, { partialFilterExpression: { remindAt: { $exists: true } } });
itemSchema.index({ userId: 1, normalizedUrl: 1 });
itemSchema.index({ status: 1, updatedAt: 1 });
itemSchema.index({ aiRetryAt: 1 }, { partialFilterExpression: { aiStatus: 'pending', aiRetryAt: { $exists: true } } });
itemSchema.index({ userId: 1, aiInputHash: 1 }, { partialFilterExpression: { aiInputHash: { $exists: true } } });
itemSchema.index({ 'linkHealth.lastCheckedAt': 1 }, { partialFilterExpression: { type: 'link' } });
// Keyword search. Atlas Vector Search index on `embedding` is created in Phase 4.
itemSchema.index(
  { title: 'text', tags: 'text', summary: 'text', note: 'text', description: 'text', content: 'text' },
  {
    name: 'item_text',
    weights: { title: 10, tags: 8, summary: 5, note: 4, description: 3, content: 1 },
    default_language: 'english',
    language_override: 'textSearchLanguage',
  },
);

export type Item = InferSchemaType<typeof itemSchema>;
export type ItemDoc = HydratedDocument<Item>;
export const ItemModel = model('Item', itemSchema);

type ItemLike = Item & { _id: unknown; createdAt: Date; updatedAt: Date };

/** Short single-line preview for cards. Notes skip their first line, which is already the title. */
function excerptOf(item: Pick<Item, 'type' | 'content'>): string | null {
  let text = item.content ?? '';
  if (item.type === 'note') text = text.split('\n').slice(1).join('\n');
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return null;
  return flat.length > 280 ? `${flat.slice(0, 277)}…` : flat;
}

/** API shape. Full `content` is only included on detail requests; lists get `excerpt`. */
export function toItemDTO(item: ItemLike, opts: { withContent?: boolean } = {}) {
  return {
    id: String(item._id),
    excerpt: item.isPrivate ? null : excerptOf(item),
    isPrivate: item.isPrivate ?? false,
    userId: String(item.userId),
    collectionId: item.collectionId ? String(item.collectionId) : null,
    type: item.type,
    url: item.url ?? null,
    title: item.title,
    description: item.description ?? null,
    note: item.note ?? '',
    summary: item.summary ?? null,
    tags: item.tags ?? [],
    category: item.category ?? null,
    status: item.status,
    processingError: item.processingError ?? null,
    aiStatus: item.aiStatus ?? 'none',
    aiError: item.aiError ?? null,
    aiRetryAt: item.aiRetryAt ?? null,
    meta: {
      siteName: item.meta?.siteName ?? null,
      favicon: item.meta?.favicon ?? null,
      coverImage: item.meta?.coverImage ?? null,
      author: item.meta?.author ?? null,
      readingTimeMin: item.meta?.readingTimeMin ?? null,
      publishedAt: item.meta?.publishedAt ?? null,
      pageCount: item.meta?.pageCount ?? null,
      youtubeId: item.meta?.youtube?.videoId ?? null,
      durationSec: item.meta?.youtube?.durationSec ?? null,
    },
    file: item.file
      ? { url: item.file.url, mimeType: item.file.mimeType, size: item.file.size, originalName: item.file.originalName ?? null }
      : null,
    isRead: item.isRead,
    isFavourite: item.isFavourite,
    isArchived: item.isArchived,
    isPinned: item.isPinned ?? false,
    remindAt: item.remindAt ? new Date(item.remindAt).toISOString() : null,
    readingProgress: item.readingProgress ?? 0,
    linkHealth: item.linkHealth?.status ?? 'unknown',
    highlightCount: item.highlightCount ?? 0,
    aiSuggestion:
      item.aiSuggestion?.collectionId && !item.aiSuggestion.dismissed && !item.collectionId
        ? { collectionId: String(item.aiSuggestion.collectionId), confidence: item.aiSuggestion.confidence ?? null }
        : null,
    source: item.source,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    ...(opts.withContent ? { content: item.content ?? '' } : {}),
  };
}

export type ItemDTO = ReturnType<typeof toItemDTO>;
