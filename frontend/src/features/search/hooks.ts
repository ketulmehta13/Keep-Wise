import { useQuery } from '@tanstack/react-query';
import { getAiStatus, getAiUsage } from './api';

/** "AI used today: X of Y" (Settings). */
export function useAiUsage(enabled = true) {
  return useQuery({ queryKey: ['ai-usage'], queryFn: getAiUsage, staleTime: 30_000, enabled });
}

export function useAiStatus() {
  return useQuery({ queryKey: ['ai-status'], queryFn: getAiStatus, staleTime: 5 * 60_000 });
}

/**
 * Whether an AI text model (Gemini or Claude) is configured on the server. AI-branded UI (AI costs, summaries,
 * AI settings) is hidden while it isn't, and reappears automatically once it is.
 */
export function useClaudeEnabled(): boolean {
  return useAiStatus().data?.llm.enabled ?? false;
}
