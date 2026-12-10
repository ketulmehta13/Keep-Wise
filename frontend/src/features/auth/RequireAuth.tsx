import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useMe } from './hooks';
import { setMonitoringUser } from '@/lib/monitoring';
import { Spinner } from '@/components/ui/Spinner';
import { Logo } from '@/components/layout/Logo';

export function FullPageLoader() {
  // After a few seconds, explain the wait (a sleeping server can take up to a minute to start).
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="grid min-h-dvh place-items-center bg-paper px-4">
      <div className="flex flex-col items-center gap-4 text-center text-ink-muted" role="status" aria-live="polite">
        <Logo />
        <Spinner />
        {slow && (
          <p className="max-w-xs text-sm">
            Waking up KeepWise… the first visit after a quiet spell can take up to a minute. Thanks for waiting.
          </p>
        )}
      </div>
    </div>
  );
}

/** Renders child routes only for signed-in users; otherwise redirects to /login. */
export function RequireAuth({ role }: { role?: 'admin' }) {
  const { data: user, isPending } = useMe();
  const location = useLocation();
  const userId = user?.id;
  useEffect(() => setMonitoringUser(userId ?? null), [userId]);

  if (isPending) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (role && user.role !== role) return <Navigate to="/app" replace />;
  return <Outlet />;
}

/** Where RequireAuth (or the invite page) sent the visitor from — same-site paths only. */
function returnPath(state: unknown): string | null {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : null;
}

/** Keeps signed-in users away from login/register — and, right after signing in, sends them back where they were going. */
export function GuestOnly() {
  const { data: user } = useMe();
  const location = useLocation();
  // Don't wait for the session check: most visitors here are signed out, so show the form
  // straight away and redirect if it turns out they're already signed in.
  if (user) return <Navigate to={returnPath(location.state) ?? '/app'} replace />;
  return <Outlet />;
}
