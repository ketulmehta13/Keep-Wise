import { api } from '@/lib/api';
import type { BulkRequest, Item, ItemCounts, ItemFilters, ItemPatch, ItemsPage } from './types';

const PAGE_SIZE = 24;

function toQuery(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  return search.toString();
}

export const listItems = (filters: ItemFilters, cursor: string | undefined, signal?: AbortSignal) =>
  api<ItemsPage>(`/items?${toQuery({ ...filters, cursor, limit: PAGE_SIZE })}`, { signal });

export const getItem = (id: string, signal?: AbortSignal) =>
  api<{ item: Item }>(`/items/${id}`, { signal }).then((r) => r.item);

export interface CreateItemBody {
  input: string;
  title?: string;
  note?: string;
  collectionId?: string | null;
  tags?: string[];
  source?: ItemSource;
  /** Notes only: encrypted, owner-only, kept out of AI and collections. */
  isPrivate?: boolean;
}

/** Where a save came from (shown in activity, used for stats). */
export type ItemSource = 'web' | 'extension' | 'share' | 'api';

export interface CreateItemResult {
  item: Item;
  /** An earlier save of the same URL, if any (the new item is still created). */
  duplicateOf: { id: string; title: string } | null;
}

export const createItem = (body: CreateItemBody) => api<CreateItemResult>('/items', { method: 'POST', body });

export interface UploadItemBody {
  file: File;
  title?: string;
  collectionId?: string | null;
  source?: ItemSource;
}

export function uploadItem({ file, title, collectionId, source }: UploadItemBody) {
  const form = new FormData();
  form.set('file', file);
  if (title) form.set('title', title);
  if (collectionId) form.set('collectionId', collectionId);
  if (source) form.set('source', source);
  return api<{ item: Item }>('/items/upload', { method: 'POST', body: form }).then((r) => r.item);
}

export const updateItem = (id: string, patch: ItemPatch) =>
  api<{ item: Item }>(`/items/${id}`, { method: 'PATCH', body: patch }).then((r) => r.item);

export const deleteItem = (id: string) => api<void>(`/items/${id}`, { method: 'DELETE' });

export const reprocessItem = (id: string) =>
  api<{ item: Item }>(`/items/${id}/reprocess`, { method: 'POST' }).then((r) => r.item);

export const bulkItems = (body: BulkRequest) =>
  api<{ matched: number; modified: number }>('/items/bulk', { method: 'POST', body });

export const getItemCounts = () => api<{ counts: ItemCounts }>('/items/counts').then((r) => r.counts);
