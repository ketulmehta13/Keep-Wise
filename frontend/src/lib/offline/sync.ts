import { useEffect, useSyncExternalStore } from 'react';
import DOMPurify from 'dompurify';
import { api } from '@/lib/api';
import { queryClient } from '@/app/queryClient';
import type { Item, ItemsPage } from '@/features/items/types';
import type { Highlight, ReaderContent } from '@/features/reader/api';
import { offlineSupported } from './db';
import { flushOutbox, listArticles, pendingItemIds, refreshOfflineState, removeArticles, saveArticle } from './index';
import { OFFLINE_FORBID_TAGS, planSync } from './logic';
import { useOfflineSettings, useOfflineState } from './state';

const PAGE_MAX = 60; // the API's per-page cap
const CONCURRENCY = 3;
const PERIODIC_MS = 15 * 60_000;

/* ---------------- online status ---------------- */

const subscribe = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};

export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);

/* ---------------- sync ---------------- */

async function newestUnread(limit: number): Promise<Item[]> {
  const items: Item[] = [];
  let cursor: string | null = null;
  do {
    const qs = new URLSearchParams({ read: 'unread', archived: 'false', status: 'ready', limit: String(Math.min(PAGE_MAX, limit - items.length)) });
    if (cursor) qs.set('cursor', cursor);
    const page: ItemsPage = await api<ItemsPage>(`/items?${qs}`);
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor && items.length < limit);
  return items;
}

async function download(item: Item): Promise<void> {
  const [content, { highlights }] = await Promise.all([
    api<ReaderContent>(`/items/${item.id}/reader`),
    api<{ highlights: Highlight[] }>(`/items/${item.id}/highlights`),
  ]);
  // Store the text only: no images, videos or links.
  const contentHtml = content.contentHtml && DOMPurify.sanitize(content.contentHtml, { FORBID_TAGS: OFFLINE_FORBID_TAGS });
  await saveArticle({ id: item.id, item, content: { ...content, contentHtml }, highlights, savedAt: Date.now() });
}

/** Loads the screens needed offline into the service worker's cache (lazy route chunks). */
function warmOfflineScreens() {
  void import('@/features/reader/ReaderPage').catch(() => undefined);
  void import('@/features/offline/OfflinePage').catch(() => undefined);
}

let running: Promise<void> | null = null;

/**
 * One sync: send queued changes, then keep the newest unread articles on this device and drop the
 * rest. With offline reading off, only the queue is sent and stored copies are removed.
 */
export function syncOffline(): Promise<void> {
  running ??= (async () => {
    if (!offlineSupported() || !navigator.onLine) return;
    const { enabled, limit } = useOfflineSettings.getState();
    useOfflineState.setState({ syncing: true, error: null });
    try {
      // Sent changes may have swapped local highlight ids for server ids: refetch what's on screen.
      if (await flushOutbox()) void queryClient.invalidateQueries({ queryKey: ['items'] });
      const stored = await listArticles();
      if (!enabled) {
        await removeArticles(stored.map((a) => a.id));
        return;
      }
      const listed = await newestUnread(limit);
      const plan = planSync(
        listed,
        stored.map((a) => ({ id: a.id, updatedAt: a.item.updatedAt })),
        await pendingItemIds(),
      );
      const byId = new Map(listed.map((i) => [i.id, i]));
      const queue = plan.download.map((id) => byId.get(id)!);
      // A few at a time: gentle on a free-tier server and on phones.
      await Promise.all(
        Array.from({ length: CONCURRENCY }, async () => {
          for (let item = queue.shift(); item; item = queue.shift()) await download(item).catch(() => undefined);
        }),
      );
      await removeArticles(plan.remove);
      warmOfflineScreens();
      useOfflineState.setState({ lastSyncAt: Date.now() });
    } catch (err) {
      useOfflineState.setState({ error: (err as Error).message });
    } finally {
      useOfflineState.setState({ syncing: false });
      await refreshOfflineState();
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** Debounced sync after library changes (e.g. a new save finished processing). */
export function requestOfflineSync(delayMs = 5_000): void {
  clearTimeout(timer);
  timer = setTimeout(() => void syncOffline(), delayMs);
}

/** Mounted once in the signed-in app: syncs on open, when the connection returns, and every 15 min. */
export function useOfflineSync(): void {
  const enabled = useOfflineSettings((s) => s.enabled);
  const limit = useOfflineSettings((s) => s.limit);

  useEffect(() => {
    if (!offlineSupported()) return;
    void refreshOfflineState();
    requestOfflineSync(1_500); // let the page's own requests go first
    const onOnline = () => requestOfflineSync(500);
    window.addEventListener('online', onOnline);
    const interval = setInterval(() => void syncOffline(), PERIODIC_MS);
    return () => {
      window.removeEventListener('online', onOnline);
      clearInterval(interval);
      clearTimeout(timer);
    };
  }, [enabled, limit]);
}
