import { api } from '@/lib/api';

export interface Tag {
  name: string;
  count: number;
  color: string | null;
  isAI: boolean;
}

export const listTags = () => api<{ tags: Tag[] }>('/tags').then((r) => r.tags);

export const updateTag = (name: string, body: { name?: string; color?: string | null }) =>
  api<{ name: string }>(`/tags/${encodeURIComponent(name)}`, { method: 'PATCH', body });

export const deleteTag = (name: string) =>
  api<{ itemsUpdated: number }>(`/tags/${encodeURIComponent(name)}`, { method: 'DELETE' });

/** Same rules as the server: "#React Hooks" → "react-hooks". */
export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}\-_.+]/gu, '')
    .slice(0, 40);
}
