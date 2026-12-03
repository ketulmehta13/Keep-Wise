import { env } from './env';
import { logger } from './logger';

/**
 * Free hosting plans (e.g. Render) put a web service to sleep after ~15 minutes without
 * incoming requests, and the next visitor waits 30–60 s while it starts again. In
 * production the API calls its own public URL every 10 minutes so it stays awake.
 *
 * URL: KEEP_ALIVE_URL, else RENDER_EXTERNAL_URL (set automatically by Render).
 * Turn off with KEEP_ALIVE=false.
 */
const EVERY_MS = 10 * 60_000;

export function startKeepAlive(): void {
  const base = (env.KEEP_ALIVE_URL ?? process.env.RENDER_EXTERNAL_URL)?.replace(/\/+$/, '');
  if (!env.isProd || !env.KEEP_ALIVE || !base) return;
  const url = `${base}/api/health`;
  const timer = setInterval(() => {
    fetch(url, { signal: AbortSignal.timeout(30_000) }).catch((err: unknown) =>
      logger.warn({ err: (err as Error).message }, 'Keep-alive ping failed'),
    );
  }, EVERY_MS);
  timer.unref();
  logger.info({ url, everyMinutes: EVERY_MS / 60_000 }, 'Keep-alive enabled');
}
