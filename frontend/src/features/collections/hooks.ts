import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as collectionsApi from './api';
import type { CollectionInput } from './types';

export const collectionKeys = {
  all: ['collections'] as const,
  detail: (id: string) => ['collections', id] as const,
};

export function useCollections() {
  return useQuery({ queryKey: collectionKeys.all, queryFn: collectionsApi.listCollections, staleTime: 30_000 });
}

export function useCollection(id: string | undefined) {
  return useQuery({
    queryKey: collectionKeys.detail(id ?? ''),
    queryFn: () => collectionsApi.getCollection(id!),
    enabled: Boolean(id),
  });
}

export function useCreateCollection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: collectionsApi.createCollection,
    onSuccess: () => qc.invalidateQueries({ queryKey: collectionKeys.all }),
  });
}

export function useUpdateCollection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<CollectionInput> }) => collectionsApi.updateCollection(id, body),
    onSuccess: (collection) => {
      qc.setQueryData(collectionKeys.detail(collection.id), collection);
      return qc.invalidateQueries({ queryKey: collectionKeys.all });
    },
  });
}

export function useDeleteCollection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: collectionsApi.deleteCollection,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: collectionKeys.all }),
        qc.invalidateQueries({ queryKey: ['items'] }),
      ]),
  });
}
