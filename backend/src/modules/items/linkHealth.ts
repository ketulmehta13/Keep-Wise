import { ItemModel, type ItemDoc } from './item.model';
import { safeFetch } from '../../services/scraper/safeFetch';
import { emitItemChanged } from '../../realtime';
import { logger } from '../../config/logger';

const DAY = 86_400_000;
/** Recheck healthy links weekly, failing ones daily. */
const RECHECK_OK_MS = 7 * DAY;
const RECHECK_FAILING_MS = DAY;
/** Consecutive failures before a link is called dead (one bad day isn't enough). */
const DEAD_AFTER = 2;

export type LinkVerdict = 'ok' | 'failed' | 'inconclusive';

/**
 * Classifies an HTTP result. 401/403/429 usually mean "bots not welcome", not "gone",
 * so they're inconclusive rather than failures.
 */
export function verdictFor(status: number): LinkVerdict {
  if (status < 400) return 'ok';
  if (status === 401 || status === 403 || status === 429) return 'inconclusive';
  return 'failed';
}

/** Checks one saved link through the SSRF-guarded fetcher and records the result. */
export async function checkLink(item: ItemDoc, checkedAt = new Date()): Promise<LinkVerdict> {
  let verdict: LinkVerdict;
  let httpStatus: number | undefined;
  try {
    const res = await safeFetch(item.url!, { maxBytes: 64 * 1024, truncate: true, timeoutMs: 15_000, accept: 'text/html,*/*;q=0.8' });
    httpStatus = res.status;
    verdict = verdictFor(res.status);
  } catch {
    // DNS gone, connection refused, timeouts: a failure (dead only after repeats).
    verdict = 'failed';
  }

  const previousFails = item.linkHealth?.failCount ?? 0;
  const failCount = verdict === 'failed' ? previousFails + 1 : verdict === 'ok' ? 0 : previousFails;
  const before = item.linkHealth?.status ?? 'unknown';
  const status = verdict === 'ok' ? 'ok' : failCount >= DEAD_AFTER ? 'dead' : before === 'dead' ? 'dead' : 'unknown';
  item.set('linkHealth', { status, httpStatus, lastCheckedAt: checkedAt, failCount });
  await item.save();
  if (status !== before) {
    emitItemChanged({ itemId: String(item._id), userId: String(item.userId), collectionIds: [item.collectionId ? String(item.collectionId) : null], action: 'updated' });
  }
  return verdict;
}

/**
 * One scheduler tick: claims a batch of links that are due and checks them. Claiming
 * (bumping lastCheckedAt first) keeps several worker instances from checking the same link.
 */
export async function checkDueLinks(batchSize = 20, now = Date.now()): Promise<number> {
  let checked = 0;
  for (let i = 0; i < batchSize; i++) {
    const claimed = await ItemModel.findOneAndUpdate(
      {
        type: 'link',
        status: 'ready',
        url: { $exists: true },
        source: { $ne: 'seed' }, // demo/sample links point at example.com and would always look broken
        $or: [
          { 'linkHealth.lastCheckedAt': { $exists: false } },
          { 'linkHealth.lastCheckedAt': null },
          { 'linkHealth.status': 'ok', 'linkHealth.lastCheckedAt': { $lt: new Date(now - RECHECK_OK_MS) } },
          { 'linkHealth.status': { $ne: 'ok' }, 'linkHealth.lastCheckedAt': { $lt: new Date(now - RECHECK_FAILING_MS) } },
        ],
      },
      { $set: { 'linkHealth.lastCheckedAt': new Date(now) } },
      { sort: { 'linkHealth.lastCheckedAt': 1, createdAt: 1 }, new: true },
    );
    if (!claimed) break;
    try {
      await checkLink(claimed, new Date(now));
      checked += 1;
    } catch (err) {
      logger.warn({ err, itemId: String(claimed._id) }, 'Link check failed');
    }
  }
  return checked;
}
