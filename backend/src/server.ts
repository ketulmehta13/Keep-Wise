import './instrument';
import http from 'node:http';
import { env } from './config/env';
import { logger } from './config/logger';
import { connectDb, disconnectDb, ensureIndexes } from './config/db';
import { logSecurityWarnings } from './config/securityCheck';
import { startKeepAlive } from './config/keepAlive';
import { createApp } from './app';
import { startWorkers, stopWorkers } from './jobs';
import { closeRealtime, initRealtime } from './realtime';
import { captureError, flushSentry } from './config/sentry';

async function main() {
  await connectDb();
  logSecurityWarnings();
  if (env.runWorkerInProcess) await startWorkers();
  const app = createApp();
  // Models are registered once the app is built; build missing indexes in the background.
  if (env.isProd) void ensureIndexes();
  const server = http.createServer(app);
  initRealtime(server);

  server.listen(env.PORT, () => {
    logger.info(`KeepWise API listening on ${env.SERVER_URL} (port ${env.PORT}, ${env.NODE_ENV})`);
    startKeepAlive();
  });

  const shutdown = (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await closeRealtime();
      if (env.runWorkerInProcess) await stopWorkers();
      await disconnectDb();
      await flushSentry();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (err) => {
    logger.error({ err }, 'Unhandled promise rejection');
    captureError(err);
  });
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start server');
  process.exit(1);
});
