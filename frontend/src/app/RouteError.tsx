import { useEffect } from 'react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button, buttonClasses } from '@/components/ui/Button';
import { reportError } from '@/lib/monitoring';
import { STALE_RELOAD_KEY, shouldAutoReload } from '@/lib/staleReload';

/** A lazy route chunk that no longer exists on the server (a new version was deployed). */
function isStaleChunk(error: unknown) {
  return error instanceof Error && /dynamically imported module|Importing a module script failed|Loading chunk/i.test(error.message);
}

/**
 * Shown by the router when a page crashes. Reports the error (once) and offers a way out;
 * inside the app shell the navigation stays usable.
 */
export function RouteError({ inShell = false }: { inShell?: boolean }) {
  const error = useRouteError();
  const stale = isStaleChunk(error);
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  useEffect(() => {
    if (!notFound && !stale) reportError(error, { source: 'route' });
  }, [error, notFound, stale]);

  // A new version was deployed: reload once by ourselves (the screen below is the fallback).
  useEffect(() => {
    if (!stale) return;
    try {
      if (!shouldAutoReload(sessionStorage.getItem(STALE_RELOAD_KEY), Date.now())) return;
      sessionStorage.setItem(STALE_RELOAD_KEY, String(Date.now()));
    } catch {
      return; // No storage (private mode): let the person press Reload.
    }
    window.location.reload();
  }, [stale]);

  const body = (
    <div role="alert" className="mx-auto max-w-md py-16 text-center">
      <AlertTriangle className="mx-auto size-10 text-danger" aria-hidden="true" />
      <h1 className="mt-4 text-xl font-semibold text-ink">
        {notFound ? 'This page wandered off' : stale ? 'KeepWise was updated' : 'Something went wrong on this page'}
      </h1>
      <p className="mt-2 text-ink-muted">
        {stale
          ? 'Reload to get the latest version.'
          : notFound
            ? 'We couldn’t find what you were looking for.'
            : 'We’ve been told about it. Your saved items are safe — try reloading.'}
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <Button onClick={() => window.location.reload()}>
          <RotateCw className="size-4" aria-hidden="true" /> Reload
        </Button>
        <Link to={inShell ? '/app' : '/'} className={buttonClasses('secondary', 'md')}>
          {inShell ? 'Go to library' : 'Back home'}
        </Link>
      </div>
    </div>
  );

  return inShell ? body : <main className="grid min-h-dvh place-items-center bg-paper px-4">{body}</main>;
}
