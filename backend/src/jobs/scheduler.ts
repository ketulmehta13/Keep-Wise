import { env } from '../config/env';
import { logger } from '../config/logger';
import { checkDueLinks } from '../modules/insights/linkHealth';
import { sendDueDigests } from '../modules/digest/digest.service';

/**
 * Periodic background work, run by whichever process runs the job workers:
 * link-health checks and weekly digests. Both claim work atomically, so running
 * several worker instances is safe.
 */
const TICK_MS = 15 * 60_000;
let timer: NodeJS.Timeout | undefined;
let running = false;

export async function schedulerTick(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const links = await checkDueLinks(25);
    const digests = await sendDueDigests();
    if (links || digests) logger.info({ links, digests }, 'Scheduler tick');
  } catch (err) {
    logger.error({ err }, 'Scheduler tick failed');
  } finally {
    running = false;
  }
}

export function startScheduler(): void {
  if (env.isTest || !env.SCHEDULER_ENABLED || timer) return;
  // First tick shortly after boot, then every 15 minutes.
  setTimeout(() => void schedulerTick(), 60_000).unref();
  timer = setInterval(() => void schedulerTick(), TICK_MS);
  timer.unref();
}

export function stopScheduler(): void {
  clearInterval(timer);
  timer = undefined;
}
