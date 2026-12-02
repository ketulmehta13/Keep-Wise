import { z } from 'zod';

export const tagNameParams = z.object({ name: z.string().trim().min(1).max(60) });

export const updateTagSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i, 'Use a hex colour like #c2410c')
      .nullable()
      .optional(),
  })
  .strict()
  .refine((v) => v.name !== undefined || v.color !== undefined, 'Nothing to update');

export type UpdateTagInput = z.infer<typeof updateTagSchema>;
