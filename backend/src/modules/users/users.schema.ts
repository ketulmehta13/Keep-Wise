import { z } from 'zod';
import { passwordSchema } from '../auth/auth.schema';

export const updateMeSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    avatarUrl: z.string().url().max(2048).nullable().optional(),
    preferences: z
      .object({
        theme: z.enum(['light', 'dark']).optional(),
        digestEnabled: z.boolean().optional(),
        digestDay: z.number().int().min(0).max(6).optional(),
        resurfaceEnabled: z.boolean().optional(),
        aiEnabled: z.boolean().optional(),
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

/** Password for password accounts; Google-only accounts type DELETE instead. */
export const deleteAccountSchema = z
  .object({
    password: z.string().max(128).optional(),
    confirm: z.string().max(20).optional(),
  })
  .strict();

/** The only client-settable onboarding field: hiding the checklist. Steps are ticked by the server. */
export const onboardingSchema = z.object({ dismissed: z.literal(true) }).strict();

export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
export type UpdateMeInput = z.infer<typeof updateMeSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
