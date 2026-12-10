import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import * as itemsApi from './api';
import { getArticle, withOfflineFallback } from '@/lib/offline';
import { useRealtimeStore } from '@/lib/realtime';
import { toast } from 'sonner';
import type { BulkRequest, Item, ItemFilters, ItemPatch, ItemsPage } from './types';
import type { CreateItemBody, CreateItemResult } from './api';
import { detectInputType } from './detect';
import { applyPatch, bulkChange, isPlaceholder, placeholderItem, prependToPages, removeFromPages, replaceInPages, updateInPages } from './optimistic';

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

function fetchItem(id: string, signal?: AbortSignal) {
  // With no connection, the copy stored for offline reading (if any).
  return withOfflineFallback(
    () => itemsApi.getItem(id, signal),
    async () => (await getArticle(id))?.item,
  );
}

/**
 * Warm an item's detail before it's opened (hover/focus on its card): the data, plus the
 * detail page's code. Cheap to call repeatedly; fresh data isn't fetched again.
 */
export function usePrefetchItem() {
  const qc = useQueryClient();
  return useCallback(
    (id: string) => {
      if (isPlaceholder(id)) return;
      void import('./ItemDetailPage');
      void qc.prefetchQuery({ queryKey: itemKeys.detail(id), queryFn: ({ signal }) => fetchItem(id, signal), staleTime: 30_000 });
    },
    [qc],
  );
}

export function useItem(id: string) {
  return useQuery({
    queryKey: itemKeys.detail(id),
    queryFn: ({ signal }) => fetchItem(id, signal),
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

/** Lists in the cache, with the filters each one was fetched with. */
function cachedLists(qc: QueryClient) {
  return qc.getQueriesData<ListData>({ queryKey: itemKeys.lists }).map(([key, data]) => ({ key, data, filters: (key[2] ?? {}) as ItemFilters }));
}

type Snapshot = { lists: Array<[readonly unknown[], ListData | undefined]>; details: Array<[string, Item | undefined]> };

async function snapshot(qc: QueryClient, ids: string[]): Promise<Snapshot> {
  await qc.cancelQueries({ queryKey: itemKeys.all });
  return {
    lists: qc.getQueriesData<ListData>({ queryKey: itemKeys.lists }),
    details: ids.map((id) => [id, qc.getQueryData<Item>(itemKeys.detail(id))]),
  };
}

function restore(qc: QueryClient, snap: Snapshot | undefined) {
  snap?.lists.forEach(([key, data]) => qc.setQueryData(key, data));
  snap?.details.forEach(([id, data]) => data && qc.setQueryData(itemKeys.detail(id), data));
}

/** Edits every cached list (dropping items that no longer belong) and the detail views. */
function editCached(qc: QueryClient, ids: string[], change: (item: Item) => Item) {
  const set = new Set(ids);
  for (const { key, data, filters } of cachedLists(qc)) if (data) qc.setQueryData(key, updateInPages(data, filters, set, change));
  for (const id of ids) {
    const detail = qc.getQueryData<Item>(itemKeys.detail(id));
    if (detail) qc.setQueryData(itemKeys.detail(id), change(detail));
  }
}

/** Error toast for a change that was shown instantly and has now been rolled back. */
export function toastUndone(err: Error) {
  toast.error('Couldn’t save that change, so it was undone', { description: err.message });
}

/**
 * Optimistic save: a placeholder card appears at once at the top of the library and is
 * swapped for the real item when the server answers (removed again if it fails).
 */
function useOptimisticSave<V>(mutationFn: (v: V) => Promise<Item>, describe: (v: V) => Parameters<typeof placeholderItem>[0]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onMutate: async (vars: V) => {
      const snap = await snapshot(qc, []);
      const temp = placeholderItem(describe(vars));
      for (const { key, data, filters } of cachedLists(qc)) if (data) qc.setQueryData(key, prependToPages(data, filters, temp));
      return { snap, tempId: temp.id };
    },
    onError: (_err, _vars, ctx) => restore(qc, ctx?.snap),
    onSuccess: (item, _vars, ctx) => {
      if (!ctx) return;
      for (const { key, data } of cachedLists(qc)) if (data) qc.setQueryData(key, replaceInPages(data, ctx.tempId, item));
    },
    onSettled: () => invalidateLibrary(qc),
  });
}

export function useCreateItem() {
  const save = useOptimisticSave(
    (body: CreateItemBody) => itemsApi.createItem(body).then((r) => ({ ...r.item, duplicateOf: r.duplicateOf })),
    (body) => {
      const type = detectInputType(body.input) ?? 'note';
      const text = body.input.trim();
      const title = body.title || (type === 'note' ? (text.split(/\r?\n/)[0] ?? '').slice(0, 120) : text);
      return { title, type, url: type === 'note' ? null : text, collectionId: body.collectionId, isPrivate: body.isPrivate };
    },
  );
  // Keep the { item, duplicateOf } result shape callers use.
  return {
    ...save,
    mutate: (body: CreateItemBody, opts?: { onSuccess?: (r: CreateItemResult) => void; onError?: (err: Error) => void }) =>
      save.mutate(body, {
        onSuccess: (item) => {
          const { duplicateOf, ...rest } = item as Item & { duplicateOf?: CreateItemResult['duplicateOf'] };
          opts?.onSuccess?.({ item: rest as Item, duplicateOf } as CreateItemResult);
        },
        onError: opts?.onError,
      }),
  };
}

export function useUploadItem() {
  return useOptimisticSave(itemsApi.uploadItem, (body: itemsApi.UploadItemBody) => ({
    title: body.title || body.file.name,
    type: body.file.type === 'application/pdf' ? 'pdf' : 'image',
    collectionId: body.collectionId,
  }));
}

/** Optimistic: the card/detail updates instantly (leaving lists it no longer fits) and rolls back if the server refuses. */
export function useUpdateItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: ItemPatch }) => itemsApi.updateItem(id, patch),
    onMutate: async ({ id, patch }) => {
      const snap = await snapshot(qc, [id]);
      editCached(qc, [id], (item) => applyPatch(item, patch));
      return snap;
    },
    onError: (_err, _vars, snap) => restore(qc, snap),
    onSuccess: (item) => qc.setQueryData(itemKeys.detail(item.id), item),
    onSettled: () => invalidateLibrary(qc),
  });
}

export function useDeleteItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: itemsApi.deleteItem,
    onMutate: async (id: string) => {
      const snap = await snapshot(qc, []);
      for (const { key, data } of cachedLists(qc)) if (data) qc.setQueryData(key, removeFromPages(data, new Set([id])));
      return snap;
    },
    onError: (_err, _id, snap) => restore(qc, snap),
    onSuccess: (_data, id) => qc.removeQueries({ queryKey: itemKeys.detail(id) }),
    onSettled: () => invalidateLibrary(qc),
  });
}

/** Optimistic bulk actions (move, tags, archive, favourite, read, delete) with rollback. */
export function useBulkItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: BulkRequest) => itemsApi.bulkItems(body),
    onMutate: async (body: BulkRequest) => {
      const snap = await snapshot(qc, body.ids);
      const change = bulkChange(body);
      if (change === 'delete') {
        for (const { key, data } of cachedLists(qc)) if (data) qc.setQueryData(key, removeFromPages(data, new Set(body.ids)));
      } else editCached(qc, body.ids, change);
      return snap;
    },
    onError: (_err, _body, snap) => restore(qc, snap),
    onSettled: () => invalidateLibrary(qc),
  });
}
