import * as Sentry from '@sentry/node';
import type { Breadcrumb, ErrorEvent } from '@sentry/node';
import { env } from './env';
import { logger } from './logger';

/**
 * Error monitoring with Sentry (free plan). Entirely optional: without SENTRY_DSN nothing is
 * initialised and every helper here is a no-op.
 *
 * Privacy: only the user's id is attached. Request bodies, cookies, auth headers, query
 * strings (search text), emails and IP addresses are stripped before anything is sent.
 */

/** Headers that are safe to keep; everything else (cookie, authorization, …) is dropped. */
const SAFE_HEADERS = new Set(['content-type', 'content-length', 'user-agent', 'accept', 'x-requested-with']);

/** Removes the query string (and fragment) from a URL or path: `/api/search?q=secret` → `/api/search`. */
export function stripQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

function scrubBreadcrumb(b: Breadcrumb): Breadcrumb | null {
  // Console breadcrumbs can carry anything a library logged; never send them.
  if (b.category === 'console') return null;
  if (b.data) {
    const data = { ...b.data };
    for (const key of ['url', 'to', 'from']) if (typeof data[key] === 'string') data[key] = stripQuery(data[key] as string);
    delete data.body;
    delete data.request_body;
    delete data.response_body;
    b = { ...b, data };
  }
  return b;
}

/** Strips personal data from an event before it leaves the server. Pure, so it can be unit-tested. */
export function scrubEvent<T extends ErrorEvent>(event: T): T {
  if (event.request) {
    const { headers, url } = event.request;
    event.request = {
      method: event.request.method,
      url: url ? stripQuery(url) : undefined,
      headers: headers
        ? Object.fromEntries(Object.entries(headers).filter(([k]) => SAFE_HEADERS.has(k.toLowerCase())))
        : undefined,
    };
  }
  if (event.user) {
    event.user = event.user.id !== undefined ? { id: event.user.id } : undefined;
  }
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb).filter((b): b is Breadcrumb => b !== null);
  }
  delete event.server_name; // host name of the instance; not needed
  return event;
}

let enabled = false;

/** Call once, as early as possible in each process (see src/instrument.ts). */
export function initSentry(processName: 'api' | 'worker'): void {
  if (!env.SENTRY_DSN || env.isTest) return;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
    release: env.SENTRY_RELEASE,
    // Low sample rate keeps performance data inside the free quota.
    tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
    // Collect the minimum: no user info, cookies, bodies, query strings or AI prompts/answers
    // (they contain page text and notes). Headers are limited to harmless ones.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpBodies: [],
      urlQueryParams: false,
      httpHeaders: { request: { allow: [...SAFE_HEADERS] }, response: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      graphQL: { document: false, variables: false },
    },
    includeServerName: false,
    maxBreadcrumbs: 30,
    initialScope: { tags: { process: processName } },
    beforeSend: (event) => scrubEvent(event),
    beforeSendTransaction: (event) => {
      if (event.request?.url) event.request.url = stripQuery(event.request.url);
      delete event.request?.query_string;
      delete event.request?.data;
      delete event.request?.cookies;
      if (event.user) event.user = event.user.id !== undefined ? { id: event.user.id } : undefined;
      return event;
    },
  });
  enabled = true;
  logger.info({ process: processName, tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE }, 'Sentry error monitoring on');
}

export const sentryEnabled = () => enabled;

/** Attach the signed-in user's id (nothing else) to errors from this request. */
export function setMonitoringUser(userId: string): void {
  if (enabled) Sentry.getIsolationScope().setUser({ id: userId });
}

/** Report an unexpected server error (5xx). */
export function captureError(err: unknown, context: { method?: string; path?: string } = {}): void {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    if (context.method) scope.setTag('http.method', context.method);
    if (context.path) scope.setTag('route', stripQuery(context.path));
    Sentry.captureException(err);
  });
}

/** Report a background job that failed for good, with its type and item id (no item content). */
export function reportJobFailure(job: { kind?: string; itemId: string }, err: unknown, attempts: number): void {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    scope.setTag('job.type', job.kind ?? 'process');
    scope.setTag('job.item_id', job.itemId);
    scope.setContext('job', { type: job.kind ?? 'process', itemId: job.itemId, attempts });
    scope.setFingerprint(['job-failed', job.kind ?? 'process', err instanceof Error ? err.name : 'unknown']);
    Sentry.captureException(err);
  });
}

/** Flush pending events before the process exits. */
export async function flushSentry(timeoutMs = 2000): Promise<void> {
  if (enabled) await Sentry.flush(timeoutMs).catch(() => undefined);
}
