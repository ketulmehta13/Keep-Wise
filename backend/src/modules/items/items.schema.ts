import { z } from 'zod';
import { objectId } from '../../utils/objectId';
import { ITEM_STATUSES, ITEM_TYPES } from './item.model';

/** Library orders. `newest` is the default and the only one before sorting existed. */
export const LIST_SORTS = ['newest', 'oldest', 'title', 'shortest'] as const;
export type ListSort = (typeof LIST_SORTS)[number];

const tagList = z.array(z.string().max(60)).max(50);
const boolParam = z.enum(['true', 'false']).transform((v) => v === 'true');
const clientSource = z.enum(['web', 'extension', 'share', 'api']);

/** Quick-add: `input` is a URL (→ link / YouTube) or free text (→ note). */
export const createItemSchema = z
  .object({
    input: z.string().trim().min(1, 'Paste a link or write a note').max(50_000),
    title: z.string().trim().max(500).optional(),
    note: z.string().max(20_000).optional(),
    collectionId: objectId.nullable().optional(),
    tags: tagList.optional(),
    source: clientSource.optional(),
    /** Notes only: encrypt at rest and keep out of AI, search embeddings and collections. */
    isPrivate: z.boolean().optional(),
  })
  .strict();

/** Multipart text fields that accompany an uploaded file. */
export const uploadFieldsSchema = z.object({
  title: z.string().trim().max(500).optional(),
  note: z.string().max(20_000).optional(),
  collectionId: z
    .union([objectId, z.literal('')])
    .optional()
    .transform((v) => v || undefined),
  tags: z
    .string()
    .max(2000)
    .optional()
    .transform((v) => (v ? v.split(',') : undefined)),
  source: clientSource.optional(),
});

export const listItemsQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(60).default(24),
  collectionId: z.union([objectId, z.literal('none')]).optional(),
  type: z.enum(ITEM_TYPES).optional(),
  tag: z.string().trim().max(60).optional(),
  favourite: boolParam.optional(),
  archived: boolParam.optional(),
  read: z.enum(['read', 'unread']).optional(),
  status: z.enum(ITEM_STATUSES).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  q: z.string().trim().max(200).optional(),
  sort: z.enum(LIST_SORTS).default('newest'),
});

export const updateItemSchema = z
  .object({
    title: z.string().trim().max(500).optional(),
    note: z.string().max(20_000).optional(),
    content: z.string().max(100_000).optional(),
    tags: tagList.optional(),
    collectionId: objectId.nullable().optional(),
    isFavourite: z.boolean().optional(),
    isArchived: z.boolean().optional(),
    isPinned: z.boolean().optional(),
    /** "Remind me" time; null clears it. */
    remindAt: z.coerce.date().nullable().optional(),
    isRead: z.boolean().optional(),
    readingProgress: z.number().min(0).max(1).optional(),
    isPrivate: z.boolean().optional(),
  })
  .strict();

const ids = z.array(objectId).min(1).max(200);

export const bulkSchema = z.union([
  z.object({ action: z.literal('move'), ids, collectionId: objectId.nullable() }).strict(),
  z.object({ action: z.literal('addTags'), ids, tags: tagList.min(1) }).strict(),
  z.object({ action: z.literal('removeTags'), ids, tags: tagList.min(1) }).strict(),
  z
    .object({
      action: z.enum(['delete', 'archive', 'unarchive', 'favourite', 'unfavourite', 'markRead', 'markUnread']),
      ids,
    })
    .strict(),
]);

export type CreateItemInput = z.infer<typeof createItemSchema>;
export type UploadFields = z.infer<typeof uploadFieldsSchema>;
export type ListItemsQuery = z.infer<typeof listItemsQuery>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export type BulkInput = z.infer<typeof bulkSchema>;

export const progressSchema = z
  .object({
    progress: z.number().min(0).max(1),
    /** Reading time since the last report (capped so a forgotten tab can't inflate stats). */
    seconds: z.number().int().min(0).max(600).default(0),
  })
  .strict();
export type ProgressInput = z.infer<typeof progressSchema>;
