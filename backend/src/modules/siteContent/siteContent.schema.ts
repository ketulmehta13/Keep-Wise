import { z } from 'zod';

/**
 * Admin-editable site content. Every block has a strict schema: plain text only (React
 * renders it, so no HTML is ever injected) and links limited to https:, mailto: or a path on
 * this site, never javascript: or data:.
 */
export const SAFE_URL = /^(https:\/\/[^\s<>"']+|mailto:[^\s<>"']+|\/(?!\/)[^\s<>"']*)$/i;
const safeUrl = z.string().trim().max(500).regex(SAFE_URL, 'Use an https:// link, a mailto: address or a path like /privacy');
const text = (max: number) => z.string().trim().max(max);

const link = z.object({ label: text(40).min(1, 'Give the link a label'), url: safeUrl }).strict();

export const footerSchema = z
  .object({
    tagline: text(160),
    /** Headed link columns (e.g. Product, Help, Social). */
    columns: z.array(z.object({ title: text(40).min(1, 'Give the column a heading'), links: z.array(link).max(6) }).strict()).max(4),
    /** Small links on the bottom row, beside the copyright. */
    links: z.array(link).max(8),
    /** `{year}` is replaced with the current year when shown. */
    copyright: text(100),
  })
  .strict();

export const announcementSchema = z
  .object({
    enabled: z.boolean(),
    message: text(200),
    tone: z.enum(['info', 'warning']),
    linkLabel: text(40),
    linkUrl: z.union([safeUrl, z.literal('')]),
  })
  .strict()
  .refine((a) => !a.enabled || a.message.length > 0, { message: 'Write a message before turning the bar on', path: ['message'] })
  .refine((a) => !a.linkLabel === !a.linkUrl, { message: 'A link needs both a label and an address', path: ['linkUrl'] });

export const SITE_BLOCKS = { footer: footerSchema, announcement: announcementSchema } as const;
export type SiteBlockKey = keyof typeof SITE_BLOCKS;
export const SITE_BLOCK_KEYS = Object.keys(SITE_BLOCKS) as SiteBlockKey[];

export type SiteContent = { [K in SiteBlockKey]: z.infer<(typeof SITE_BLOCKS)[K]> };

/** What the site shows until an admin edits a block (and if the stored copy is unusable). */
export const DEFAULT_SITE_CONTENT: SiteContent = {
  footer: {
    tagline: 'Save anything. Find it fast.',
    columns: [
      {
        title: 'Product',
        links: [
          { label: 'Your library', url: '/app' },
          { label: 'Collections', url: '/app/collections' },
          { label: 'Create account', url: '/register' },
        ],
      },
      {
        title: 'Help',
        links: [
          { label: 'Sign in', url: '/login' },
          { label: 'Forgot password', url: '/forgot-password' },
          { label: 'Privacy policy', url: '/privacy' },
        ],
      },
    ],
    links: [{ label: 'Privacy', url: '/privacy' }],
    copyright: '© {year} KeepWise',
  },
  announcement: { enabled: false, message: '', tone: 'info', linkLabel: '', linkUrl: '' },
};

export const blockKeyParams = z.object({ key: z.enum(SITE_BLOCK_KEYS as [SiteBlockKey, ...SiteBlockKey[]]) });
export const updateBlockBody = z.object({ data: z.unknown(), expectedVersion: z.number().int().min(0) }).strict();
export const restoreBody = z.object({ version: z.number().int().min(1), expectedVersion: z.number().int().min(0) }).strict();
