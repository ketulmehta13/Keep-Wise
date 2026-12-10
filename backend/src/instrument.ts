/**
 * Loaded first by server.ts and worker.ts so Sentry can instrument Express, HTTP and
 * MongoDB before they are imported. Does nothing unless SENTRY_DSN is set.
 */
import { initSentry } from './config/sentry';

initSentry(process.argv.some((a) => /worker\.(ts|js)$/.test(a)) ? 'worker' : 'api');
