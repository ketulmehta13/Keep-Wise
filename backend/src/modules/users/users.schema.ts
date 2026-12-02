import { z } from 'zod';
import { passwordSchema } from '../auth/auth.schema';
import { THEMES } from './user.model';

export const updateMeSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    avatarUrl: z.string().url().max(2048).nullable().optional(),
    preferences: z
      .object({
        theme: z.enum(THEMES).optional(),
        digestEnabled: z.boolean().optional(),
        digestDay: z.number().int().min(0).max(6).optional(),
        resurfaceEnabled: z.boolean().optional(),
        timezone: z.string().max(64).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const changePasswordSchema = z.object({
  currentPassword: z.string().max(128).optional(),
  newPassword: passwordSchema,
});

export type UpdateMeInput = z.infer<typeof updateMeSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
