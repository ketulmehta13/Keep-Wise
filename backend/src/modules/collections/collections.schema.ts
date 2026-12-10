import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a hex colour like #c2410c');

export const createCollectionSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(80),
    description: z.string().trim().max(500).optional(),
    emoji: z.string().trim().max(16).optional(),
    color: hexColor.optional(),
  })
  .strict();

export const updateCollectionSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(80).optional(),
    description: z.string().trim().max(500).optional(),
    emoji: z.string().trim().max(16).nullable().optional(),
    color: hexColor.nullable().optional(),
    /** An item in this collection whose image becomes the cover; null goes back to automatic. */
    coverItemId: z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid item').nullable().optional(),
  })
  .strict();

export type CreateCollectionInput = z.infer<typeof createCollectionSchema>;
export type UpdateCollectionInput = z.infer<typeof updateCollectionSchema>;
