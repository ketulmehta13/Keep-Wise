import { api } from '@/lib/api';

export interface AiStatus {
  llm: { enabled: boolean; provider?: string; model?: string };
  embeddings: { enabled: boolean; model?: string };
  vectorSearch: 'atlas' | 'memory';
}

export const getAiStatus = () => api<AiStatus>('/ai/status');

export interface AiUsageToday {
  enabled: boolean;
  summaries: { used: number; limit: number; blocked: boolean; reason: 'user' | 'global' | null };
  resetsAt: string;
}

export const getAiUsage = () => api<AiUsageToday>('/ai/usage');
