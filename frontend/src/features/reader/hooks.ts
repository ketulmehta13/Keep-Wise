import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getArticle, isLocalId, isNetworkError, LOCAL_PREFIX, pendingItemIds, queueChange, updateArticle, withOfflineFallback } from '@/lib/offline';
import { requestOfflineSync } from '@/lib/offline/sync';
import * as readerApi from './api';

const highlightsKey = (itemId: string) => ['items', 'highlights', itemId] as const;

export function useReader(id: string) {
  // Content is fixed once processed; don't refetch it under the reader's scroll position.
  return useQuery({
    queryKey: ['reader', id],
    queryFn: () =>
      withOfflineFallback(
        () => readerApi.getReader(id),
        async () => (await getArticle(id))?.content,
      ),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export function useHighlights(itemId: string) {
  return useQuery({
    queryKey: highlightsKey(itemId),
    queryFn: () =>
      withOfflineFallback(
        async () => {
          const highlights = await readerApi.listHighlights(itemId);
          // Keep the stored copy current, unless it holds offline changes not yet sent.
          if (!(await pendingItemIds()).has(itemId)) void updateArticle(itemId, (a) => ({ ...a, highlights }));
          return highlights;
        },
        async () => (await getArticle(itemId))?.highlights,
      ),
  });
}

/** Online: straight to the API. Offline (or a highlight made offline): queued on the stored copy. */
async function onlineOrQueued<T>(itemId: string, forceQueue: boolean, online: () => Promise<T>, queued: () => Promise<T>): Promise<T> {
  if (!forceQueue) {
    try {
      return await online();
    } catch (err) {
      if (!isNetworkError(err)) throw err;
    }
  }
  if (!(await getArticle(itemId))) throw new Error('You’re offline, and this article isn’t saved on this device');
  const result = await queued();
  requestOfflineSync(2_000); // sends right away if the connection is actually back
  return result;
}

async function storedHighlight(itemId: string, id: string): Promise<readerApi.Highlight> {
  const h = (await getArticle(itemId))?.highlights.find((x) => x.id === id);
  if (!h) throw new Error('Highlight not found');
  return h;
}

export function useHighlightMutations(itemId: string) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: highlightsKey(itemId) });
  return {
    create: useMutation({
      mutationFn: (body: Parameters<typeof readerApi.createHighlight>[1]) =>
        onlineOrQueued(
          itemId,
          false,
          () => readerApi.createHighlight(itemId, body),
          async () => {
            const local: readerApi.Highlight = {
              id: `${LOCAL_PREFIX}${crypto.randomUUID()}`,
              itemId,
              text: body.selector.exact,
              note: body.note ?? '',
              color: body.color,
              selector: body.selector,
              createdAt: new Date().toISOString(),
            };
            await queueChange({ kind: 'highlight:create', itemId, tempId: local.id, body }, local);
            return local;
          },
        ),
      onSettled: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...patch }: { id: string; note?: string; color?: readerApi.HighlightColor }) =>
        onlineOrQueued(
          itemId,
          // A highlight made offline has no server id yet: its edits must go through the queue.
          isLocalId(id),
          () => readerApi.updateHighlight(id, patch),
          async () => {
            await queueChange({ kind: 'highlight:update', itemId, highlightId: id, patch });
            return storedHighlight(itemId, id);
          },
        ),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        onlineOrQueued(
          itemId,
          isLocalId(id),
          () => readerApi.deleteHighlight(id),
          async () => {
            await queueChange({ kind: 'highlight:delete', itemId, highlightId: id });
          },
        ),
      onSettled: refresh,
    }),
  };
}
