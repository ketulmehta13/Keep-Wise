export type ItemType = 'link' | 'note' | 'image' | 'pdf' | 'youtube';
export type ItemStatus = 'pending' | 'processing' | 'ready' | 'failed';

export interface Item {
  id: string;
  excerpt: string | null;
  userId: string;
  collectionId: string | null;
  type: ItemType;
  url: string | null;
  title: string;
  description: string | null;
  note: string;
  summary: string | null;
  tags: string[];
  category: string | null;
  status: ItemStatus;
  processingError: string | null;
  aiStatus: 'none' | 'pending' | 'done' | 'failed' | 'skipped';
  aiError: string | null;
  /** Set while the summary waits for the daily AI limit to reset, or for the AI provider to recover. */
  aiRetryAt: string | null;
  meta: {
    siteName: string | null;
    favicon: string | null;
    coverImage: string | null;
    author: string | null;
    readingTimeMin: number | null;
    publishedAt: string | null;
    pageCount: number | null;
    youtubeId: string | null;
    durationSec: number | null;
  };
  file: { url: string; mimeType: string; size: number; originalName: string | null } | null;
  isRead: boolean;
  isFavourite: boolean;
  isArchived: boolean;
  /** Pinned items lead every list they appear in. */
  isPinned: boolean;
  /** "Remind me" time (ISO), or null. */
  remindAt: string | null;
  readingProgress: number;
  linkHealth: 'unknown' | 'ok' | 'dead';
  highlightCount: number;
  /** Encrypted note: owner-only, never in collections, AI or search embeddings. */
  isPrivate: boolean;
  /** Smart-collection suggestion for unfiled items. */
  aiSuggestion: { collectionId: string; confidence: number | null } | null;
  source: string;
  createdAt: string;
  updatedAt: string;
  /** Present on detail responses only. */
  content?: string;
}

export interface ItemsPage {
  items: Item[];
  nextCursor: string | null;
}

export interface ItemFilters {
  collectionId?: string;
  type?: ItemType;
  tag?: string;
  favourite?: boolean;
  archived?: boolean;
  read?: 'read' | 'unread';
  q?: string;
  from?: string;
  sort?: ListSort;
}

/** Library orders; `newest` is the default. */
export const LIST_SORTS = ['newest', 'oldest', 'title', 'shortest'] as const;
export type ListSort = (typeof LIST_SORTS)[number];

export interface ItemCounts {
  all: number;
  favourites: number;
  archived: number;
  unread: number;
}

export type ItemPatch = Partial<
  Pick<Item, 'title' | 'note' | 'tags' | 'collectionId' | 'isFavourite' | 'isArchived' | 'isPinned' | 'remindAt' | 'isRead' | 'content' | 'isPrivate'>
>;

export type BulkRequest =
  | { action: 'move'; ids: string[]; collectionId: string | null }
  | { action: 'addTags' | 'removeTags'; ids: string[]; tags: string[] }
  | {
      action: 'delete' | 'archive' | 'unarchive' | 'favourite' | 'unfavourite' | 'markRead' | 'markUnread';
      ids: string[];
    };

export const TYPE_LABELS: Record<ItemType, string> = {
  link: 'Link',
  note: 'Note',
  image: 'Image',
  pdf: 'PDF',
  youtube: 'Video',
};
