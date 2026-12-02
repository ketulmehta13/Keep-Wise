import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { invalidateLibrary } from '@/features/items/hooks';
import type { Item } from '@/features/items/types';

export type ResurfaceAction = 'later' | 'read' | 'dismiss';

export interface CollectionSuggestion {
  name: string;
  itemIds: string[];
  titles: string[];
}

export const discoverKeys = {
  all: ['discover'] as const,
  related: (id: string) => ['discover', 'related', id] as const,
  resurface: ['discover', 'resurface'] as const,
  suggestions: ['discover', 'collection-suggestions'] as const,
};

export function useRelated(itemId: string, enabled = true) {
  return useQuery({
    queryKey: discoverKeys.related(itemId),
    queryFn: () => api<{ items: Item[] }>(`/discover/related/${itemId}`).then((r) => r.items),
    enabled,
    staleTime: 60_000,
  });
}

export function useResurface() {
  return useQuery({
    queryKey: discoverKeys.resurface,
    queryFn: () => api<{ items: Item[] }>('/discover/resurface').then((r) => r.items),
    staleTime: 10 * 60_000,
  });
}

export function useRespondToResurface() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: ResurfaceAction }) =>
      api<void>(`/discover/resurface/${id}`, { method: 'POST', body: { action } }),
    // Drop the card right away; the next fetch decides what (if anything) replaces it.
    onMutate: ({ id }) => qc.setQueryData<Item[]>(discoverKeys.resurface, (items) => items?.filter((i) => i.id !== id)),
    onSettled: (_d, _e, { action }) => (action === 'read' ? invalidateLibrary(qc) : undefined),
  });
}

export function useAnswerSuggestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) =>
      api<{ item: Item }>(`/discover/suggestion/${id}`, { method: 'POST', body: { accept } }).then((r) => r.item),
    onSettled: () => invalidateLibrary(qc),
  });
}

export function useCollectionSuggestions(enabled = true) {
  return useQuery({
    queryKey: discoverKeys.suggestions,
    queryFn: () => api<{ suggestions: CollectionSuggestion[] }>('/discover/collection-suggestions').then((r) => r.suggestions),
    enabled,
    staleTime: 30 * 60_000,
  });
}
