import { AiUsageModel, type AiUsage } from '../../modules/ai/aiUsage.model';
import { logger } from '../../config/logger';

/** USD per million tokens [input, output]. Cache writes ≈1.25× input, reads ≈0.1× input. */
const PRICES: Record<string, [number, number]> = {
  'claude-fable-5-2': [8, 40],
  'claude-opus-5-5': [4, 20],
  'claude-opus-5': [5, 25],
  'claude-opus-4-8': [5, 25],
  'claude-sonnet-5-5': [2, 10],
  'claude-sonnet-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-haiku-4-5': [1, 5],
  // Gemini paid-tier list prices; the free tier costs nothing (estimates are an upper bound).
  'gemini-flash-latest': [0.3, 2.5],
  'gemini-2.5-flash': [0.3, 2.5],
  'gemini-2.5-flash-lite': [0.1, 0.4],
  'gemini-flash-lite-latest': [0.1, 0.4],
  'voyage-3.5': [0.06, 0],
  'voyage-3.5-lite': [0.02, 0],
};

export function estimateCostUsd(model: string, t: { input: number; output: number; cacheRead?: number; cacheWrite?: number }): number {
  const [inp, out] = PRICES[model] ?? [0, 0];
  const cost = (t.input * inp + t.output * out + (t.cacheRead ?? 0) * inp * 0.1 + (t.cacheWrite ?? 0) * inp * 1.25) / 1_000_000;
  return Math.round(cost * 1e6) / 1e6;
}

type UsageInput = Partial<Omit<AiUsage, 'createdAt' | 'userId' | 'itemId'>> &
  Pick<AiUsage, 'feature' | 'provider' | 'model'> & { userId?: string; itemId?: string };

/** Fire-and-forget: usage logging never fails the user's request. */
export function logAiUsage(entry: UsageInput): void {
  logger.info(
    {
      ai: {
        feature: entry.feature,
        provider: entry.provider,
        model: entry.model,
        inputTokens: entry.inputTokens ?? 0,
        outputTokens: entry.outputTokens ?? 0,
        latencyMs: entry.latencyMs ?? 0,
        costUsd: entry.costUsd ?? 0,
        success: entry.success ?? true,
      },
    },
    'AI call',
  );
  AiUsageModel.create(entry).catch((err) => logger.warn({ err }, 'Failed to log AI usage'));
}
