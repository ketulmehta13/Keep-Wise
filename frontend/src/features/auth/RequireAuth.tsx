import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useMe } from './hooks';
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

  if (isPending) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (role && user.role !== role) return <Navigate to="/app" replace />;
  return <Outlet />;
}

/** Keeps signed-in users away from login/register. */
export function GuestOnly() {
  const { data: user, isPending } = useMe();
  if (isPending) return <FullPageLoader />;
  if (user) return <Navigate to="/app" replace />;
  return <Outlet />;
}
