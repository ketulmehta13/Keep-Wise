import { useQuery } from '@tanstack/react-query';
import { listArticles } from '@/lib/offline';
import { useOfflineState } from '@/lib/offline/state';

export const offlineKeys = { articles: ['offline', 'articles'] as const, usage: ['offline', 'usage'] as const };

/** Downloaded articles, read straight from this device (works with no connection). */
export function useOfflineArticles() {
  // Re-read whenever the set of stored ids changes after a sync.
  const ids = useOfflineState((s) => s.ids);
  return useQuery({ queryKey: [...offlineKeys.articles, [...ids].sort().join()], queryFn: listArticles, networkMode: 'always', staleTime: Infinity });
}

/** Space this site uses on the device (offline copies plus cached app files). */
export function useStorageUsage() {
  const ids = useOfflineState((s) => s.ids);
  return useQuery({
    queryKey: [...offlineKeys.usage, ids.size],
    queryFn: async () => (navigator.storage?.estimate ? ((await navigator.storage.estimate()).usage ?? null) : null),
    networkMode: 'always',
  });
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return '—';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
