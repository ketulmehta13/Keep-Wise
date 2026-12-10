import type { BulkRequest, Item, ItemFilters, ItemPatch, ItemsPage } from './types';

/*
 * Cache edits for optimistic updates. Pure (no React Query), so they're unit-tested; the
 * hooks apply them to every cached list, keyed by that list's filters.
 */

/**
 * Whether an item still belongs in a list with these filters. Text search and date
 * filters can't be judged on the client, so those lists keep the item until refetched.
 */
export function matchesFilters(item: Item, f: ItemFilters): boolean {
  if (item.isArchived !== (f.archived ?? false)) return false;
  if (f.collectionId && item.collectionId !== f.collectionId) return false;
  if (f.type && item.type !== f.type) return false;
  if (f.tag && !item.tags.includes(f.tag)) return false;
  if (f.favourite && !item.isFavourite) return false;
  if (f.read === 'read' && !item.isRead) return false;
  if (f.read === 'unread' && item.isRead) return false;
  return true;
}

type Pages = { pages: ItemsPage[]; pageParams: unknown[] };

const mapPages = (data: Pages, fn: (items: Item[]) => Item[]): Pages => ({ ...data, pages: data.pages.map((p) => ({ ...p, items: fn(p.items) })) });

/** Applies `change` to the matching items; drops those that no longer fit the list. */
export function updateInPages(data: Pages, filters: ItemFilters, ids: ReadonlySet<string>, change: (item: Item) => Item): Pages {
  return mapPages(data, (items) =>
    items.flatMap((item) => {
      if (!ids.has(item.id)) return [item];
      const next = change(item);
      return matchesFilters(next, filters) ? [next] : [];
    }),
  );
}

export const removeFromPages = (data: Pages, ids: ReadonlySet<string>): Pages => mapPages(data, (items) => items.filter((i) => !ids.has(i.id)));

/** Puts a new item at the top of lists it belongs to (newest first). */
export function prependToPages(data: Pages, filters: ItemFilters, item: Item): Pages {
  if (filters.q || filters.from || !matchesFilters(item, filters) || !data.pages.length) return data;
  const [first, ...rest] = data.pages;
  return { ...data, pages: [{ ...first!, items: [item, ...first!.items.filter((i) => i.id !== item.id)] }, ...rest] };
}

/** Replaces a placeholder (or any item) by id everywhere it appears. */
export const replaceInPages = (data: Pages, id: string, item: Item): Pages => mapPages(data, (items) => items.map((i) => (i.id === id ? item : i)));

export const applyPatch = (item: Item, patch: ItemPatch): Item => ({ ...item, ...patch });

/** What a bulk action does to one item, or 'delete'. */
export function bulkChange(req: BulkRequest): ((item: Item) => Item) | 'delete' {
  switch (req.action) {
    case 'delete':
      return 'delete';
    case 'move':
      return (i) => ({ ...i, collectionId: req.collectionId });
    case 'addTags':
      return (i) => ({ ...i, tags: [...new Set([...i.tags, ...req.tags])] });
    case 'removeTags':
      return (i) => ({ ...i, tags: i.tags.filter((t) => !req.tags.includes(t)) });
    case 'archive':
      return (i) => ({ ...i, isArchived: true });
    case 'unarchive':
      return (i) => ({ ...i, isArchived: false });
    case 'favourite':
      return (i) => ({ ...i, isFavourite: true });
    case 'unfavourite':
      return (i) => ({ ...i, isFavourite: false });
    case 'markRead':
      return (i) => ({ ...i, isRead: true });
    case 'markUnread':
      return (i) => ({ ...i, isRead: false });
  }
}

let tempSeq = 0;

/** A placeholder card shown the moment you press Save, replaced by the real item. */
export function placeholderItem(input: { title: string; type: Item['type']; url?: string | null; collectionId?: string | null; isPrivate?: boolean }, now = new Date()): Item {
  const at = now.toISOString();
  return {
    id: `temp-${Date.now()}-${++tempSeq}`,
    excerpt: null,
    userId: '',
    collectionId: input.collectionId ?? null,
    type: input.type,
    url: input.url ?? null,
    title: input.title,
    description: null,
    note: '',
    summary: null,
    tags: [],
    category: null,
    status: 'pending',
    processingError: null,
    aiStatus: 'none',
    aiError: null,
    aiRetryAt: null,
    meta: { siteName: null, favicon: null, coverImage: null, author: null, readingTimeMin: null, publishedAt: null, pageCount: null, youtubeId: null, durationSec: null },
    file: null,
    isRead: false,
    isFavourite: false,
    isArchived: false,
    isPinned: false,
    remindAt: null,
    readingProgress: 0,
    linkHealth: 'unknown',
    highlightCount: 0,
    isPrivate: input.isPrivate ?? false,
    aiSuggestion: null,
    source: 'web',
    createdAt: at,
    updatedAt: at,
  };
}

export const isPlaceholder = (id: string) => id.startsWith('temp-');
