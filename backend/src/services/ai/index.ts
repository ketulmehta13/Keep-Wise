import { env } from '../../config/env';
import { AnthropicProvider } from './anthropic';
import { GeminiProvider } from './gemini';
import { LocalEmbeddings } from './embeddings/local';
import { VoyageEmbeddings } from './embeddings/voyage';
import type { EmbeddingProvider, LlmProvider } from './types';

/**
 * Single entry point for AI. Callers ask for "the LLM" / "the embedder"; which
 * provider backs them is decided by .env (AI_PROVIDER, EMBEDDINGS_PROVIDER).
 */
let llm: LlmProvider | null | undefined;
let embedder: EmbeddingProvider | null | undefined;

export function getLlm(): LlmProvider | null {
  if (llm === undefined) {
    llm = env.aiProvider === 'gemini' ? new GeminiProvider() : env.aiProvider === 'anthropic' ? new AnthropicProvider() : null;
  }
  return llm;
}

export function getEmbedder(): EmbeddingProvider | null {
  if (embedder === undefined) {
    embedder =
      env.EMBEDDINGS_PROVIDER === 'voyage'
        ? new VoyageEmbeddings()
        : env.EMBEDDINGS_PROVIDER === 'local'
          ? new LocalEmbeddings()
          : null;
  }
  return embedder;
}

export function aiStatus() {
  return {
    llm: env.aiProvider ? { enabled: true, provider: env.aiProvider, model: env.aiModel } : { enabled: false },
    embeddings: getEmbedder() ? { enabled: true, model: getEmbedder()!.id } : { enabled: false },
  };
}

export * from './types';
export { AiUnavailableError } from './retry';
export { CATEGORIES, type Category } from './categories';
