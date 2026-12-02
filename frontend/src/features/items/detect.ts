import type { ItemType } from './types';

// Mirrors backend/src/utils/url.ts classifyInput so the quick-add badge matches what the server will save.
const BARE_DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?(\/\S*)?$/i;
const YT_HOSTS = ['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'youtu.be'];

export function detectInputType(input: string): Extract<ItemType, 'link' | 'youtube' | 'note'> | null {
  const text = input.trim();
  if (!text) return null;
  if (/\s/.test(text)) return 'note';
  const candidate = /^https?:\/\//i.test(text) ? text : BARE_DOMAIN.test(text) ? `https://${text}` : null;
  if (!candidate) return 'note';
  try {
    const host = new URL(candidate).hostname.toLowerCase().replace(/^www\./, '');
    return YT_HOSTS.includes(host) ? 'youtube' : 'link';
  } catch {
    return 'note';
  }
}

export const UPLOAD_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf'];
export const MAX_UPLOAD_MB = 15;

/** Client-side pre-check; the server re-checks the actual file bytes. */
export function validateUpload(file: File): string | null {
  if (!UPLOAD_TYPES.includes(file.type)) return 'Only PNG, JPEG, GIF, WebP images and PDFs can be saved.';
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `That file is over ${MAX_UPLOAD_MB} MB.`;
  return null;
}
