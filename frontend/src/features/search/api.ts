import { api } from '@/lib/api';
import type { Item, ItemFilters } from '@/features/items/types';

export type SearchMode = 'hybrid' | 'keyword' | 'semantic';

export interface SearchHit extends Item {
  score: number;
  matchedBy: Array<'keyword' | 'meaning'>;
}

export interface SearchResponse {
  items: SearchHit[];
  query: { text: string; dateLabel: string | null; mode: SearchMode; semantic: boolean };
}

export function searchItems(filters: ItemFilters & { q: string; mode: SearchMode }, signal?: AbortSignal) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return api<SearchResponse>(`/search?${params.toString()}`, { signal });
}

export interface AiStatus {
  llm: { enabled: boolean; provider?: string; model?: string };
  embeddings: { enabled: boolean; model?: string };
  vectorSearch: 'atlas' | 'memory';
}

export const getAiStatus = () => api<AiStatus>('/ai/status');

export interface AiUsageToday {
  enabled: boolean;
  summaries: { used: number; limit: number; blocked: boolean; reason: 'user' | 'global' | null };
  questions: { used: number; limit: number; blocked: boolean; reason: 'user' | 'global' | null };
  resetsAt: string;
}

export const getAiUsage = () => api<AiUsageToday>('/ai/usage');
