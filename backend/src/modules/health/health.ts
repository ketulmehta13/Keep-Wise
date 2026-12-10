import type { RequestHandler } from 'express';
import mongoose from 'mongoose';
import { getQueue, type QueueStats } from '../../jobs/queue';
import { logger } from '../../config/logger';

/**
 * GET /api/health — for Render's health check and UptimeRobot.
 * Cheap: no database query (just the driver's connection state) and the queue counts are
 * cached so frequent pings don't hit Redis. Never includes secrets, hosts or versions.
 * 200 when the database is connected, 503 otherwise (so monitors alert on it).
 */
const QUEUE_CACHE_MS = 30_000;
const QUEUE_TIMEOUT_MS = 1_500;

type QueueHealth = { driver: 'inline' | 'bullmq'; status: 'up' | 'down' } & Partial<QueueStats>;

let cached: { at: number; value: QueueHealth } | null = null;

async function queueHealth(): Promise<QueueHealth> {
  if (cached && Date.now() - cached.at < QUEUE_CACHE_MS) return cached.value;
  const queue = getQueue();
  let value: QueueHealth;
  try {
    const stats = await Promise.race([
      queue.stats(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('queue stats timed out')), QUEUE_TIMEOUT_MS).unref()),
    ]);
    value = { driver: queue.driver, status: 'up', ...stats };
  } catch (err) {
    logger.warn({ err: (err as Error).message }, 'Health check: queue unavailable');
    value = { driver: queue.driver, status: 'down' };
  }
  cached = { at: Date.now(), value };
  return value;
}

/** For tests. */
export function resetHealthCache(): void {
  cached = null;
}

export const healthHandler: RequestHandler = async (_req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  const queue = await queueHealth();
  res.setHeader('Cache-Control', 'no-store');
  res.status(dbUp ? 200 : 503).json({
    status: dbUp ? (queue.status === 'up' ? 'ok' : 'degraded') : 'down',
    uptime: Math.round(process.uptime()),
    db: dbUp ? 'up' : 'down',
    queue,
  });
};
