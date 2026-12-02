import { ItemModel } from '../modules/items/item.model';
import { logger } from '../config/logger';
import { closeBrowser } from '../services/scraper/browser';
import { closeOcr } from '../services/ocr';
import { closeQueue, getQueue } from './queue';
import { processItem } from './processItem';

const SWEEP_EVERY_MS = 5 * 60_000;
let sweepTimer: NodeJS.Timeout | undefined;

/** Queue an item for processing. Never throws: a failed enqueue is picked up by the sweep. */
export function enqueueItem(itemId: string): void {
  getQueue()
    .enqueue({ itemId })
    .catch((err) => logger.error({ err, itemId }, 'Failed to enqueue item'));
}

/**
 * Re-queues items that never finished: pending for over a minute (e.g. created while
 * workers were down) or stuck "processing" for over 10 minutes (worker crashed).
 */
export async function recoverStuckItems(): Promise<number> {
  const now = Date.now();
  const stuck = await ItemModel.find(
    {
      $or: [
        { status: 'pending', updatedAt: { $lt: new Date(now - 60_000) } },
        { status: 'processing', updatedAt: { $lt: new Date(now - 10 * 60_000) } },
      ],
    },
    { _id: 1 },
  )
    .limit(500)
    .lean();
  for (const item of stuck) enqueueItem(String(item._id));
  if (stuck.length) logger.info({ count: stuck.length }, 'Re-queued unfinished items');
  return stuck.length;
}

export async function startWorkers(): Promise<void> {
  const queue = getQueue();
  await queue.startWorker(processItem);
  await recoverStuckItems().catch((err) => logger.error({ err }, 'Stuck-item sweep failed'));
  sweepTimer = setInterval(() => {
    recoverStuckItems().catch((err) => logger.error({ err }, 'Stuck-item sweep failed'));
  }, SWEEP_EVERY_MS);
  sweepTimer.unref();
  logger.info({ driver: queue.driver }, 'Item workers started');
}

export async function stopWorkers(): Promise<void> {
  clearInterval(sweepTimer);
  await closeQueue();
  await Promise.all([closeBrowser(), closeOcr()]);
}

/** Test helper: wait until the in-process queue is idle. */
export function waitForQueueIdle(): Promise<void> {
  return getQueue().drain();
}
