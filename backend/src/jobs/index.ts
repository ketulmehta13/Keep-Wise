import { startScheduler, stopScheduler } from './scheduler';
import { ItemModel } from '../modules/items/item.model';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { closeBrowser } from '../services/scraper/browser';
import { closeOcr } from '../services/ocr';
import { getEmbedder, getLlm } from '../services/ai';
import { ensureVectorIndex } from '../services/ai/vectorSearch';
import { closeQueue, getQueue, type JobContext, type JobKind, type ProcessItemData } from './queue';
import { processItem } from './processItem';
import { enrichItem } from './enrichItem';

const SWEEP_EVERY_MS = 5 * 60_000;
let sweepTimer: NodeJS.Timeout | undefined;

/** True when any AI step (Claude analysis or embeddings) is configured. */
export const aiActive = () => Boolean(getLlm() || getEmbedder());

/** Queue work for an item. Never throws: a failed enqueue is picked up by the sweep. */
export function enqueueItem(itemId: string, kind: JobKind = 'process'): void {
  getQueue()
    .enqueue({ itemId, kind })
    .catch((err) => logger.error({ err, itemId, kind }, 'Failed to enqueue item job'));
}

function handleJob(data: ProcessItemData, ctx: JobContext): Promise<void> {
  const kind = data.kind ?? 'process';
  if (kind === 'process') return processItem(data, ctx);
  return enrichItem(data.itemId, ctx, { embedOnly: kind === 'embed' });
}

/**
 * Re-queues work that never finished: processing that stalled or never started, and
 * AI enrichment left pending (e.g. created while workers were down, or deferred until a
 * daily AI limit resets).
 */
export async function recoverStuckItems(): Promise<number> {
  const now = Date.now();
  const [stuck, unenriched] = await Promise.all([
    ItemModel.find(
      {
        $or: [
          { status: 'pending', updatedAt: { $lt: new Date(now - 60_000) } },
          { status: 'processing', updatedAt: { $lt: new Date(now - 10 * 60_000) } },
        ],
      },
      { _id: 1 },
    )
      .limit(500)
      .lean(),
    // Includes enrichment deferred by a daily AI limit or an outage, once its retry time has come.
    ItemModel.find(
      {
        status: 'ready',
        aiStatus: 'pending',
        updatedAt: { $lt: new Date(now - 5 * 60_000) },
        $or: [{ aiRetryAt: { $exists: false } }, { aiRetryAt: null }, { aiRetryAt: { $lte: new Date(now) } }],
      },
      { _id: 1 },
    )
      .limit(500)
      .lean(),
  ]);
  for (const item of stuck) enqueueItem(String(item._id), 'process');
  for (const item of unenriched) enqueueItem(String(item._id), 'enrich');
  const total = stuck.length + unenriched.length;
  if (total) logger.info({ processing: stuck.length, enrichment: unenriched.length }, 'Re-queued unfinished items');
  return total;
}

/** Probes the embedding size once and creates the Atlas vector index (or falls back to in-memory search). */
async function prepareVectorSearch(): Promise<void> {
  const embedder = getEmbedder();
  if (!embedder || env.isTest) return;
  const [probe] = await embedder.embed(['dimension probe'], 'document');
  if (probe?.length) await ensureVectorIndex(probe.length);
}

export async function startWorkers(): Promise<void> {
  const queue = getQueue();
  await queue.startWorker(handleJob);
  await recoverStuckItems().catch((err) => logger.error({ err }, 'Stuck-item sweep failed'));
  sweepTimer = setInterval(() => {
    recoverStuckItems().catch((err) => logger.error({ err }, 'Stuck-item sweep failed'));
  }, SWEEP_EVERY_MS);
  sweepTimer.unref();
  // In the background: may download the local embedding model on first run.
  prepareVectorSearch().catch((err) => logger.warn({ err: (err as Error).message }, 'Vector search setup failed'));
  startScheduler();
  logger.info({ driver: queue.driver, claude: Boolean(getLlm()), embeddings: getEmbedder()?.id ?? 'off' }, 'Item workers started');
}

export async function stopWorkers(): Promise<void> {
  clearInterval(sweepTimer);
  stopScheduler();
  await closeQueue();
  await Promise.all([closeBrowser(), closeOcr()]);
}

/** Test helper: wait until the in-process queue is idle. */
export function waitForQueueIdle(): Promise<void> {
  return getQueue().drain();
}
