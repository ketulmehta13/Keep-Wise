import type { Category } from './categories';

export interface ItemForAnalysis {
  type: 'link' | 'note' | 'image' | 'pdf' | 'youtube';
  title: string;
  url?: string | null;
  siteName?: string | null;
  description?: string | null;
  note?: string | null;
  content?: string | null;
  /** Raw image for vision analysis (screenshots, photos). */
  image?: { data: Buffer; mediaType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' };
  existingTags: string[];
}

export interface ItemAnalysis {
  summary: string;
  category: Category;
  tags: string[];
}

export interface CallContext {
  userId?: string;
  itemId?: string;
}

/** Text model: swap implementations via AI_PROVIDER. */
export interface LlmProvider {
  readonly id: string;
  analyzeItem(item: ItemForAnalysis, ctx: CallContext): Promise<ItemAnalysis>;
}

/** Embedding model: swap implementations via EMBEDDINGS_PROVIDER. */
export interface EmbeddingProvider {
  /** Stored on each item so vectors from different models are never compared. */
  readonly id: string;
  /** Minimum similarity (Atlas scale: (1 + cosine) / 2) for a "meaning" match to count. */
  readonly minScore?: number;
  embed(texts: string[], kind: 'document' | 'query', ctx?: CallContext): Promise<number[][]>;
}

/** The model declined (safety refusal) or produced unusable output; retrying won't help. */
export class AiPermanentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiPermanentError';
  }
}
