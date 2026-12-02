import { env } from '../../../config/env';
import { estimateCostUsd, logAiUsage } from '../usage';
import type { CallContext, EmbeddingProvider } from '../types';

const DEFAULT_MODEL = 'voyage-3.5';

/** Voyage AI hosted embeddings (the provider Anthropic recommends alongside Claude). */
export class VoyageEmbeddings implements EmbeddingProvider {
  private readonly model = env.EMBEDDINGS_MODEL ?? DEFAULT_MODEL;
  readonly id = `voyage:${this.model}`;
  readonly minScore = 0.7;

  async embed(texts: string[], kind: 'document' | 'query', ctx: CallContext = {}): Promise<number[][]> {
    const started = Date.now();
    const res = await fetch('https://api.voyageai.com/v1/embeddings', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.VOYAGE_API_KEY}` },
      body: JSON.stringify({ input: texts.map((t) => t.slice(0, 16_000)), model: this.model, input_type: kind }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Voyage embeddings failed (HTTP ${res.status})`);
    const json = (await res.json()) as { data: Array<{ embedding: number[]; index: number }>; usage?: { total_tokens?: number } };
    const tokens = json.usage?.total_tokens ?? 0;
    logAiUsage({
      ...ctx,
      feature: kind === 'query' ? 'search' : 'embed',
      provider: 'voyage',
      model: this.model,
      inputTokens: tokens,
      costUsd: estimateCostUsd(this.model, { input: tokens, output: 0 }),
      latencyMs: Date.now() - started,
    });
    return json.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
  }
}
