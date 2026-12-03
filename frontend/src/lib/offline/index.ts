/**
 * Offline reading: stored copies of articles, a snapshot of the signed-in user so the app can open
 * with no connection, and a queue of changes made offline. Everything is cleared on sign-out.
 */
import { api, ApiError } from '@/lib/api';
import type { Item } from '@/features/items/types';
import type { Highlight, ReaderContent } from '@/features/reader/api';
import type { User } from '@/types/api';
import { idbClear, idbDelete, idbGet, idbGetAll, idbKeys, idbPut, idbUpdate, offlineSupported } from './db';
import { applyToHighlights, enqueue, flushQueue, replaceCreated, type FailureKind, type OutboxEntry } from './logic';
import { useOfflineState } from './state';

export type { OutboxEntry } from './logic';
export { LOCAL_PREFIX, isLocalId } from './logic';

export interface OfflineArticle {
  id: string;
  item: Item;
  content: ReaderContent;
  highlights: Highlight[];
  savedAt: number;
}

/** True when a request failed because there's no connection (not because the server said no). */
export const isNetworkError = (err: unknown) => err instanceof ApiError && err.status === 0;

/** Online first; with no connection, the stored copy (if this device has one). */
export async function withOfflineFallback<T>(online: () => Promise<T>, fallback: () => Promise<T | undefined>): Promise<T> {
  try {
    return await online();
  } catch (err) {
    if (isNetworkError(err)) {
      const stored = await fallback().catch(() => undefined);
      if (stored !== undefined) return stored;
    }
    throw err;
  }
}

const classify = (err: unknown): FailureKind =>
  err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 408 && err.status !== 429 ? 'drop' : 'retry';

/* ---------------- user snapshot ---------------- */

/** Remembers who is signed in; a different account on this device wipes the previous one's copies. */
export async function rememberUser(user: User): Promise<void> {
  if (!offlineSupported()) return;
  try {
    const previous = await idbGet<User>('meta', 'user');
    if (previous && previous.id !== user.id) await clearOfflineData();
    await idbPut('meta', user, 'user');
  } catch {
    /* offline support is best-effort */
  }
}

export async function getCachedUser(): Promise<User | null> {
  if (!offlineSupported()) return null;
  return (await idbGet<User>('meta', 'user').catch(() => undefined)) ?? null;
}

/** Sign-out, account deletion: nothing of this account stays on the device. */
export async function clearOfflineData(): Promise<void> {
  useOfflineState.setState({ ids: new Set(), pending: 0, lastSyncAt: null, error: null });
  if (!offlineSupported()) return;
  await Promise.all([idbClear('articles'), idbClear('meta')]).catch(() => undefined);
}

/* ---------------- articles ---------------- */

export const getArticle = (id: string) => (offlineSupported() ? idbGet<OfflineArticle>('articles', id).catch(() => undefined) : Promise.resolve(undefined));

export async function listArticles(): Promise<OfflineArticle[]> {
  if (!offlineSupported()) return [];
  const all = await idbGetAll<OfflineArticle>('articles').catch(() => []);
  return all.sort((a, b) => b.item.createdAt.localeCompare(a.item.createdAt));
}

export async function saveArticle(article: OfflineArticle): Promise<void> {
  await idbPut('articles', article);
  useOfflineState.setState((s) => ({ ids: new Set(s.ids).add(article.id) }));
}

export async function removeArticles(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await Promise.all(ids.map((id) => idbDelete('articles', id)));
  useOfflineState.setState((s) => {
    const next = new Set(s.ids);
    ids.forEach((id) => next.delete(id));
    return { ids: next };
  });
}

/** Updates a stored copy if there is one (no-op otherwise). */
export async function updateArticle(id: string, fn: (a: OfflineArticle) => OfflineArticle): Promise<void> {
  if (!offlineSupported()) return;
  await idbUpdate<OfflineArticle>('articles', id, (a) => (a ? fn(a) : undefined)).catch(() => undefined);
}

/** Loads which items are on this device (for the ✓ on cards) and how many changes wait to sync. */
export async function refreshOfflineState(): Promise<void> {
  if (!offlineSupported()) return;
  const [keys, outbox] = await Promise.all([idbKeys('articles').catch(() => []), readOutbox()]);
  useOfflineState.setState({ ids: new Set(keys.map(String)), pending: outbox.length });
}

/* ---------------- changes made offline ---------------- */

const readOutbox = async () => (offlineSupported() ? ((await idbGet<OutboxEntry[]>('meta', 'outbox').catch(() => undefined)) ?? []) : []);

/**
 * Queues a change for when the connection is back and applies it to the stored copy, so the
 * reader shows it right away. Returns false if this browser can't store anything.
 */
export async function queueChange(entry: OutboxEntry, local?: Highlight): Promise<boolean> {
  if (!offlineSupported()) return false;
  const queue = await idbUpdate<OutboxEntry[]>('meta', 'outbox', (q) => enqueue(q ?? [], entry));
  await updateArticle(entry.itemId, (a) => {
    switch (entry.kind) {
      case 'progress':
        return { ...a, content: { ...a.content, readingProgress: entry.progress }, item: { ...a.item, readingProgress: entry.progress } };
      case 'read':
        return { ...a, item: { ...a.item, isRead: true } };
      default:
        return { ...a, highlights: applyToHighlights(a.highlights, entry, local) };
    }
  });
  useOfflineState.setState({ pending: queue?.length ?? 0 });
  return true;
}

/** Sends queued changes; keeps whatever couldn't be sent yet. Returns how many were sent. */
export async function flushOutbox(): Promise<number> {
  const queue = await readOutbox();
  if (!queue.length) return 0;
  const result = await flushQueue(
    queue,
    {
      saveProgress: (id, progress, seconds) => api(`/items/${id}/progress`, { method: 'POST', body: { progress, seconds } }),
      markRead: (id) => api(`/items/${id}`, { method: 'PATCH', body: { isRead: true } }),
      createHighlight: (itemId, body) => api<{ highlight: Highlight }>(`/items/${itemId}/highlights`, { method: 'POST', body }).then((r) => r.highlight),
      updateHighlight: (id, patch) => api(`/highlights/${id}`, { method: 'PATCH', body: patch }),
      deleteHighlight: (id) => api(`/highlights/${id}`, { method: 'DELETE' }),
    },
    classify,
  );
  // Keep anything queued while this flush was running (appended after the snapshot).
  const next = await idbUpdate<OutboxEntry[]>('meta', 'outbox', (current) => {
    const added = (current ?? []).slice(queue.length);
    const merged = [...result.remaining, ...added];
    return merged.length ? merged : undefined;
  });
  if (result.created.length) {
    const items = new Set(result.created.map((c) => c.highlight.itemId));
    await Promise.all([...items].map((id) => updateArticle(id, (a) => ({ ...a, highlights: replaceCreated(a.highlights, result.created) }))));
  }
  useOfflineState.setState({ pending: next?.length ?? 0 });
  return result.sent;
}

export const pendingItemIds = async () => new Set((await readOutbox()).map((e) => e.itemId));
