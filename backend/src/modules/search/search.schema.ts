import { z } from 'zod';
import { objectId } from '../../utils/objectId';
import { ITEM_TYPES } from '../items/item.model';

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1, 'Type something to search for').max(300),
  /** hybrid = keywords + meaning (default); keyword = exact words only; semantic = meaning only. */
  mode: z.enum(['hybrid', 'keyword', 'semantic']).default('hybrid'),
  type: z.enum(ITEM_TYPES).optional(),
  tag: z.string().trim().max(60).optional(),
  collectionId: objectId.optional(),
  read: z.enum(['read', 'unread']).optional(),
  archived: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  favourite: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  from: z.coerce.date().optional(),
});

export type SearchQuery = z.infer<typeof searchQuerySchema>;
