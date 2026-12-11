import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { DEFAULT_SITE_CONTENT, normalizeSiteContent, type SiteBlockKey, type SiteContent } from '@/lib/siteContent';

export const siteContentKey = ['site-content'] as const;
const adminKey = (key: SiteBlockKey) => ['admin', 'site-content', key] as const;

/** What the footer and announcement bar show. Defaults until it loads, or if it can't. */
export function useSiteContent(): SiteContent {
  const { data } = useQuery({
    queryKey: siteContentKey,
    queryFn: () => api<{ content: unknown }>('/site-content', { noRefresh: true }).then((r) => normalizeSiteContent(r.content)),
    staleTime: 5 * 60_000,
    retry: 1,
  });
  return data ?? DEFAULT_SITE_CONTENT;
}

export interface SiteBlock<K extends SiteBlockKey = SiteBlockKey> {
  key: K;
  data: SiteContent[K];
  version: number;
  updatedAt: string | null;
  isDefault: boolean;
}
export interface SiteBlockVersion<K extends SiteBlockKey = SiteBlockKey> {
  version: number;
  data: SiteContent[K];
  createdAt: string;
}

export function useSiteBlock<K extends SiteBlockKey>(key: K, enabled = true) {
  return useQuery({
    queryKey: adminKey(key),
    queryFn: () => api<{ block: SiteBlock<K>; history: SiteBlockVersion<K>[] }>(`/admin/site-content/${key}`),
    enabled,
  });
}

/** Save or restore a block; afterwards the editor and the live site both refresh. */
export function useSiteBlockMutations<K extends SiteBlockKey>(key: K) {
  const qc = useQueryClient();
  const done = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: adminKey(key) }),
      qc.invalidateQueries({ queryKey: siteContentKey }),
      qc.invalidateQueries({ queryKey: ['admin', 'audit'] }),
    ]);
  const save = useMutation({
    mutationFn: (v: { data: SiteContent[K]; expectedVersion: number }) =>
      api<{ block: SiteBlock<K> }>(`/admin/site-content/${key}`, { method: 'PUT', body: v }),
    onSuccess: done,
  });
  const restore = useMutation({
    mutationFn: (v: { version: number; expectedVersion: number }) =>
      api<{ block: SiteBlock<K> }>(`/admin/site-content/${key}/restore`, { method: 'POST', body: v }),
    onSuccess: done,
  });
  return { save, restore, reload: () => qc.invalidateQueries({ queryKey: adminKey(key) }) };
}
