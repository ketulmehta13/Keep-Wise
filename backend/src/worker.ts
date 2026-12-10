/**
 * Standalone job worker (production): `npm run worker`.
 * Requires Redis (BullMQ). Run the API with RUN_WORKER_IN_PROCESS=false when using this.
 */
import './instrument';
import { env } from './config/env';
import { logger } from './config/logger';
import { connectDb, disconnectDb } from './config/db';
import { startWorkers, stopWorkers } from './jobs';
import { closeRealtime, initRealtimeEmitter } from './realtime';
import { flushSentry } from './config/sentry';

async function main() {
  if (env.queueDriver !== 'bullmq') {
    logger.fatal('The standalone worker needs REDIS_URL. Without Redis, jobs run inside the API process instead.');
    process.exit(1);
  }
  await connectDb();
  initRealtimeEmitter(); // push live updates to API instances via Redis
  await startWorkers();

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, stopping worker`);
    setTimeout(() => process.exit(1), 15_000).unref();
    await stopWorkers();
    await closeRealtime();
    await disconnectDb();
    await flushSentry();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err }, 'Worker failed to start');
  process.exit(1);
});
