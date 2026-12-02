import { api } from '@/lib/api';
import type { Collection, CollectionInput } from './types';

export const listCollections = () =>
  api<{ collections: Collection[] }>('/collections').then((r) => r.collections);

export const getCollection = (id: string) =>
  api<{ collection: Collection }>(`/collections/${id}`).then((r) => r.collection);

export const createCollection = (body: CollectionInput) =>
  api<{ collection: Collection }>('/collections', {
    method: 'POST',
    body: { ...body, emoji: body.emoji || undefined, color: body.color || undefined },
  }).then((r) => r.collection);

export const updateCollection = (id: string, body: Partial<CollectionInput>) =>
  api<{ collection: Collection }>(`/collections/${id}`, { method: 'PATCH', body }).then((r) => r.collection);

export const deleteCollection = (id: string) => api<void>(`/collections/${id}`, { method: 'DELETE' });
