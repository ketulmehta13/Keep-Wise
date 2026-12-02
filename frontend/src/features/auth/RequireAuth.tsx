import { Navigate, Outlet, useLocation } from 'react-router';
import { useMe } from './hooks';
import { Spinner } from '@/components/ui/Spinner';
import { Logo } from '@/components/layout/Logo';

export function FullPageLoader() {
  return (
    <div className="grid min-h-dvh place-items-center bg-paper">
      <div className="flex flex-col items-center gap-4 text-ink-muted">
        <Logo />
        <Spinner />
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
