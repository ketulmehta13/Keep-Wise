import path from 'node:path';
import { env } from '../../../config/env';
import type { EmbeddingProvider } from '../types';

const DEFAULT_MODEL = 'Xenova/bge-small-en-v1.5'; // 384 dims, MIT licence
// BGE models expect this prefix on search queries (not on documents).
const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: ';
// ~512 tokens is the model limit; keep inputs comfortably below it.
const MAX_CHARS = 1800;

type Extractor = (texts: string[], opts: { pooling: 'cls' | 'mean'; normalize: boolean }) => Promise<{ tolist(): number[][] }>;

/**
 * Runs a small open embedding model in-process (ONNX via Transformers.js):
 * no API key, no per-call cost. Weights (~35 MB) download once into the cache dir.
 */
export class LocalEmbeddings implements EmbeddingProvider {
  private readonly model = env.EMBEDDINGS_MODEL ?? DEFAULT_MODEL;
  readonly id = `local:${this.model}`;
  // BGE scores everything fairly high (unrelated pairs ≈0.70–0.79, related ≈0.79–0.87, calibrated
  // on sample data); combined with the relative gap in search, this keeps only genuine matches.
  readonly minScore = 0.77;
  private extractor: Promise<Extractor> | null = null;

  private load(): Promise<Extractor> {
    if (!this.extractor) {
      this.extractor = import('@huggingface/transformers').then(async ({ pipeline, env: hf }) => {
        hf.cacheDir = path.resolve(env.EMBEDDINGS_CACHE_DIR ?? '.cache/models');
        return (await pipeline('feature-extraction', this.model, { dtype: 'q8' })) as unknown as Extractor;
      });
      this.extractor.catch(() => {
        this.extractor = null;
      });
    }
    return this.extractor;
  }

  async embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]> {
    const extractor = await this.load();
    const inputs = texts.map((t) => (kind === 'query' ? QUERY_PREFIX : '') + t.slice(0, MAX_CHARS));
    const output = await extractor(inputs, { pooling: 'cls', normalize: true });
    return output.tolist();
  }
}
