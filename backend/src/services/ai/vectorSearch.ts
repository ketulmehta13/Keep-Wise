import type { Types } from 'mongoose';
import { ItemModel } from '../../modules/items/item.model';
import { env } from '../../config/env';
import { logger } from '../../config/logger';

export const VECTOR_INDEX = 'item_embedding';

export interface VectorScope {
  userId: Types.ObjectId;
  /** Shared collections the user can read. */
  collectionIds: Types.ObjectId[];
  embeddingModel: string;
  archived?: boolean;
}

export interface VectorHit {
  _id: Types.ObjectId;
  score: number;
}

let mode: 'atlas' | 'memory' = env.VECTOR_SEARCH === 'memory' ? 'memory' : 'atlas';

export const vectorSearchMode = () => mode;

/**
 * Creates/updates the Atlas Vector Search index. On plain MongoDB (no Atlas search)
 * this fails and we switch to in-memory similarity for the life of the process.
 */
export async function ensureVectorIndex(dimensions: number): Promise<void> {
  if (env.VECTOR_SEARCH === 'memory') return;
  const definition = {
    fields: [
      { type: 'vector', path: 'embedding', numDimensions: dimensions, similarity: 'cosine' },
      { type: 'filter', path: 'userId' },
      { type: 'filter', path: 'collectionId' },
      { type: 'filter', path: 'isArchived' },
      { type: 'filter', path: 'embeddingModel' },
    ],
  };
  try {
    const existing = await ItemModel.collection.listSearchIndexes(VECTOR_INDEX).toArray();
    if (!existing.length) {
      await ItemModel.collection.createSearchIndex({ name: VECTOR_INDEX, type: 'vectorSearch', definition });
      logger.info({ dimensions }, 'Created Atlas vector search index');
    } else {
      const current = (existing[0] as { latestDefinition?: { fields?: Array<{ numDimensions?: number }> } }).latestDefinition;
      if (current?.fields?.[0]?.numDimensions !== dimensions) {
        await ItemModel.collection.updateSearchIndex(VECTOR_INDEX, definition);
        logger.info({ dimensions }, 'Updated Atlas vector search index');
      }
    }
    mode = 'atlas';
  } catch (err) {
    if (env.VECTOR_SEARCH === 'atlas') throw err;
    mode = 'memory';
    logger.info({ reason: (err as Error).message }, 'Atlas Vector Search unavailable — using in-memory similarity');
  }
}

function scopeFilter(scope: VectorScope) {
  return {
    $or: [{ userId: scope.userId }, ...(scope.collectionIds.length ? [{ collectionId: { $in: scope.collectionIds } }] : [])],
    isArchived: scope.archived ?? false,
    embeddingModel: scope.embeddingModel,
  };
}

async function atlasSearch(vector: number[], scope: VectorScope, limit: number): Promise<VectorHit[]> {
  return ItemModel.aggregate<VectorHit>([
    {
      $vectorSearch: {
        index: VECTOR_INDEX,
        path: 'embedding',
        queryVector: vector,
        numCandidates: Math.max(limit * 10, 100),
        limit,
        filter: scopeFilter(scope),
      },
    },
    { $project: { _id: 1, score: { $meta: 'vectorSearchScore' } } },
  ]);
}

const MEMORY_SCAN_LIMIT = 10_000;

/** Exact cosine similarity in Node — fine for personal libraries of a few thousand items. */
async function memorySearch(vector: number[], scope: VectorScope, limit: number): Promise<VectorHit[]> {
  const top: VectorHit[] = [];
  const cursor = ItemModel.find(scopeFilter(scope), { embedding: 1 }).select('+embedding').limit(MEMORY_SCAN_LIMIT).lean().cursor();
  for await (const doc of cursor) {
    const emb = doc.embedding as number[] | undefined;
    if (!emb || emb.length !== vector.length) continue;
    let dot = 0;
    for (let i = 0; i < emb.length; i++) dot += emb[i]! * vector[i]!;
    // Atlas reports cosine as (1 + cos) / 2; use the same scale so thresholds work in both modes.
    const score = (1 + dot) / 2;
    if (top.length < limit || score > top[top.length - 1]!.score) {
      top.push({ _id: doc._id, score });
      top.sort((a, b) => b.score - a.score);
      if (top.length > limit) top.pop();
    }
  }
  return top;
}

export async function vectorSearch(vector: number[], scope: VectorScope, limit = 50): Promise<VectorHit[]> {
  if (mode === 'atlas') {
    try {
      return await atlasSearch(vector, scope, limit);
    } catch (err) {
      // Index still building, or not an Atlas cluster: answer from memory this time.
      logger.debug({ err: (err as Error).message }, 'Atlas vector search failed; falling back to memory');
      if (/Unrecognized pipeline stage|not supported|\$vectorSearch is not allowed/i.test((err as Error).message)) mode = 'memory';
    }
  }
  return memorySearch(vector, scope, limit);
}
