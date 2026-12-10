import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import * as itemsApi from './api';
import { getArticle, withOfflineFallback } from '@/lib/offline';
import { useRealtimeStore } from '@/lib/realtime';
import type { BulkRequest, Item, ItemFilters, ItemPatch, ItemsPage } from './types';

export const itemKeys = {
  all: ['items'] as const,
  lists: ['items', 'list'] as const,
  list: (filters: ItemFilters) => ['items', 'list', filters] as const,
  detail: (id: string) => ['items', 'detail', id] as const,
  counts: ['items', 'counts'] as const,
};

/** Refresh everything an item change can affect: lists, counts, collection counts, tag counts. */
export function invalidateLibrary(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: itemKeys.all }),
    qc.invalidateQueries({ queryKey: ['collections'] }),
    qc.invalidateQueries({ queryKey: ['tags'] }),
  ]);
}

type ListData = InfiniteData<ItemsPage, string | undefined>;

function mapListItems(qc: QueryClient, fn: (items: Item[]) => Item[]) {
  qc.setQueriesData<ListData>({ queryKey: itemKeys.lists }, (data) =>
    data ? { ...data, pages: data.pages.map((p) => ({ ...p, items: fn(p.items) })) } : data,
  );
}

const isProcessing = (item: Item) =>
  item.status === 'pending' ||
  item.status === 'processing' ||
  // A summary waiting for the AI limit to reset isn't "in progress": don't poll for it.
  (item.status === 'ready' && item.aiStatus === 'pending' && !item.aiRetryAt);

/** Polls while anything on screen is still being processed; stops once all are ready/failed. */
export function useItems(filters: ItemFilters) {
  return useInfiniteQuery({
    queryKey: itemKeys.list(filters),
    queryFn: ({ pageParam, signal }) => itemsApi.listItems(filters, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Live updates (Socket.io) normally refresh this; poll only when disconnected.
    refetchInterval: (query) =>
      !useRealtimeStore.getState().connected && query.state.data?.pages.some((p) => p.items.some(isProcessing)) ? 3_000 : false,
  });
}

export function useItem(id: string) {
  return useQuery({
    queryKey: itemKeys.detail(id),
    // With no connection, the copy stored for offline reading (if any).
    queryFn: ({ signal }) =>
      withOfflineFallback(
        () => itemsApi.getItem(id, signal),
        async () => (await getArticle(id))?.item,
      ),
    refetchInterval: (query) => (!useRealtimeStore.getState().connected && query.state.data && isProcessing(query.state.data) ? 2_500 : false),
  });
}

export function useReprocessItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: itemsApi.reprocessItem,
    onSuccess: (item) => qc.setQueryData(itemKeys.detail(item.id), item),
    onSettled: () => invalidateLibrary(qc),
  });
}

export function useItemCounts() {
  return useQuery({ queryKey: itemKeys.counts, queryFn: itemsApi.getItemCounts, staleTime: 15_000 });
}

export function useCreateItem() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: itemsApi.createItem, onSuccess: () => invalidateLibrary(qc) });
}

export function useUploadItem() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: itemsApi.uploadItem, onSuccess: () => invalidateLibrary(qc) });
}

/** Optimistic: the card/detail updates instantly and rolls back if the server refuses. */
export function useUpdateItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: ItemPatch }) => itemsApi.updateItem(id, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: itemKeys.all });
      const lists = qc.getQueriesData<ListData>({ queryKey: itemKeys.lists });
      const detail = qc.getQueryData<Item>(itemKeys.detail(id));
      mapListItems(qc, (items) => items.map((i) => (i.id === id ? { ...i, ...patch } : i)));
      if (detail) qc.setQueryData<Item>(itemKeys.detail(id), { ...detail, ...patch });
      return { lists, detail };
    },
    onError: (_err, { id }, ctx) => {
      ctx?.lists.forEach(([key, data]) => qc.setQueryData(key, data));
      if (ctx?.detail) qc.setQueryData(itemKeys.detail(id), ctx.detail);
    },
    onSuccess: (item) => qc.setQueryData(itemKeys.detail(item.id), item),
    onSettled: () => invalidateLibrary(qc),
  });
}

export function useDeleteItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: itemsApi.deleteItem,
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: itemKeys.lists });
      const lists = qc.getQueriesData<ListData>({ queryKey: itemKeys.lists });
      mapListItems(qc, (items) => items.filter((i) => i.id !== id));
      return { lists };
    },
    onError: (_err, _id, ctx) => ctx?.lists.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSuccess: (_data, id) => qc.removeQueries({ queryKey: itemKeys.detail(id) }),
    onSettled: () => invalidateLibrary(qc),
  });
}

export function useBulkItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: BulkRequest) => itemsApi.bulkItems(body),
    onSettled: () => invalidateLibrary(qc),
  });
}
