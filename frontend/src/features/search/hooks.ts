import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ItemFilters } from '@/features/items/types';
import { getAiStatus, getAiUsage, searchItems, type SearchMode } from './api';

export function useSearch(filters: ItemFilters & { q: string; mode: SearchMode }) {
  return useQuery({
    // Lives under ['items'] so item edits/deletes invalidate search results too.
    queryKey: ['items', 'search', filters],
    queryFn: ({ signal }) => searchItems(filters, signal),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

/** "AI used today: X of Y" (Settings). */
export function useAiUsage(enabled = true) {
  return useQuery({ queryKey: ['ai-usage'], queryFn: getAiUsage, staleTime: 30_000, enabled });
}

export function useAiStatus() {
  return useQuery({ queryKey: ['ai-status'], queryFn: getAiStatus, staleTime: 5 * 60_000 });
}

/**
 * Whether an AI text model (Gemini or Claude) is configured on the server. AI-branded UI (Ask, AI costs, summaries,
 * AI settings) is hidden while it isn't, and reappears automatically once it is.
 */
export function useClaudeEnabled(): boolean {
  return useAiStatus().data?.llm.enabled ?? false;
}
