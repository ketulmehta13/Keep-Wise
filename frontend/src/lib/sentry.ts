import * as Sentry from '@sentry/react';
import { scrubEvent } from './sentryScrub';

/** Loaded on demand by monitoring.ts, only when VITE_SENTRY_DSN is set. */
export function start(dsn: string) {
  Sentry.init({
    dsn,
    environment: import.meta.env.VITE_SENTRY_ENVIRONMENT || import.meta.env.MODE,
    release: import.meta.env.VITE_SENTRY_RELEASE || undefined,
    integrations: [Sentry.browserTracingIntegration()],
    // Low sample rate keeps performance data inside the free quota.
    tracesSampleRate: Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
    // Only trace our own API; never attach trace headers to third-party requests.
    tracePropagationTargets: [/^\/api\//],
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpBodies: [],
      urlQueryParams: false,
      httpHeaders: false,
    },
    maxBreadcrumbs: 30,
    beforeSend: (event) => scrubEvent(event),
    beforeSendTransaction: (event) => scrubEvent(event),
    beforeBreadcrumb: (crumb) => (crumb.category === 'console' || crumb.category?.startsWith('ui.') ? null : crumb),
  });
  return Sentry;
}
