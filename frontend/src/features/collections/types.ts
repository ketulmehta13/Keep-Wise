export type CollectionRole = 'owner' | 'editor' | 'viewer';

export interface Collection {
  id: string;
  name: string;
  description: string;
  emoji: string | null;
  color: string | null;
  /** Chosen cover item, or null for an automatic mosaic. */
  coverItemId: string | null;
  /** Up to four cover images (the chosen one, or the newest). */
  coverImages: string[];
  ownerId: string;
  role: CollectionRole;
  memberCount: number;
  isPublic: boolean;
  slug: string | null;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CollectionInput {
  name: string;
  description?: string;
  emoji?: string | null;
  color?: string | null;
  coverItemId?: string | null;
}

export const canEdit = (c: Pick<Collection, 'role'>) => c.role === 'owner' || c.role === 'editor';
