export type CollectionRole = 'owner' | 'editor' | 'viewer';

export interface Collection {
  id: string;
  name: string;
  description: string;
  emoji: string | null;
  color: string | null;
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
}

export const canEdit = (c: Pick<Collection, 'role'>) => c.role === 'owner' || c.role === 'editor';
