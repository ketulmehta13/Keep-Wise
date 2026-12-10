import { env } from '../config/env';
import { logger } from '../config/logger';
import { checkDueLinks } from '../modules/items/linkHealth';
import { sendDueDigests } from '../modules/digest/digest.service';
import { purgeExpiredTrash } from '../modules/trash/trash.service';
import { sendDueReminders } from '../modules/reminders/reminders.service';

/**
 * Periodic background work, run by whichever process runs the job workers:
 * link-health checks, weekly digests, reminder emails and emptying old Trash. Both claim work atomically, so running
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
    const purged = await purgeExpiredTrash();
    const reminders = await sendDueReminders();
    if (links || digests || purged || reminders) logger.info({ links, digests, purged, reminders }, 'Scheduler tick');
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
