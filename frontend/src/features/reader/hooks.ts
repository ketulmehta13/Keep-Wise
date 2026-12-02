import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as readerApi from './api';

const highlightsKey = (itemId: string) => ['items', 'highlights', itemId] as const;

export function useReader(id: string) {
  // Content is fixed once processed; don't refetch it under the reader's scroll position.
  return useQuery({ queryKey: ['reader', id], queryFn: () => readerApi.getReader(id), staleTime: Infinity, refetchOnWindowFocus: false });
}

export function useHighlights(itemId: string) {
  return useQuery({ queryKey: highlightsKey(itemId), queryFn: () => readerApi.listHighlights(itemId) });
}

export function useHighlightMutations(itemId: string) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: highlightsKey(itemId) });
  return {
    create: useMutation({ mutationFn: (body: Parameters<typeof readerApi.createHighlight>[1]) => readerApi.createHighlight(itemId, body), onSettled: refresh }),
    update: useMutation({ mutationFn: ({ id, ...body }: { id: string; note?: string; color?: readerApi.HighlightColor }) => readerApi.updateHighlight(id, body), onSettled: refresh }),
    remove: useMutation({ mutationFn: readerApi.deleteHighlight, onSettled: refresh }),
  };
}
