/**
 * Error reporting facade. Sentry is optional: without VITE_SENTRY_DSN nothing is downloaded
 * and these functions only log in development. With it, the SDK loads in its own chunk after
 * the app starts, and errors raised before then are queued.
 */
type SentryApi = Awaited<ReturnType<typeof import('./sentry').start>>;

const DSN = import.meta.env.VITE_SENTRY_DSN as string | undefined;

let sentry: SentryApi | null = null;
let queue: Array<(s: SentryApi) => void> = [];
const reported = new WeakSet<object>();

function withSentry(fn: (s: SentryApi) => void) {
  if (!DSN) return;
  if (sentry) fn(sentry);
  else if (queue.length < 20) queue.push(fn);
}

export function initMonitoring(): void {
  if (!DSN) return;
  import('./sentry')
    .then(({ start }) => {
      sentry = start(DSN);
      const pending = queue;
      queue = [];
      pending.forEach((fn) => fn(sentry!));
    })
    .catch(() => {
      queue = [];
    });
}

/** Report an error once (React's root hooks and route error screens can both see the same one). */
export function reportError(error: unknown, context?: { source: string; componentStack?: string }): void {
  if (error && typeof error === 'object') {
    if (reported.has(error)) return;
    reported.add(error);
  }
  if (import.meta.env.DEV) console.error(`[${context?.source ?? 'error'}]`, error);
  withSentry((s) =>
    s.withScope((scope) => {
      if (context?.source) scope.setTag('source', context.source);
      if (context?.componentStack) scope.setContext('react', { componentStack: context.componentStack });
      s.captureException(error);
    }),
  );
}

/** Attach only the user's id to future reports; pass null on sign-out. */
export function setMonitoringUser(id: string | null): void {
  withSentry((s) => s.setUser(id ? { id } : null));
}
