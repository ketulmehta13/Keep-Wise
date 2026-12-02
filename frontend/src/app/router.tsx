import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { FullPageLoader, GuestOnly, RequireAuth } from '@/features/auth/RequireAuth';
import { CardSkeleton } from '@/components/ui/Skeleton';

// Route-level code splitting.
const LandingPage = lazy(() => import('@/pages/LandingPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));
const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const RegisterPage = lazy(() => import('@/features/auth/RegisterPage'));
const LibraryPage = lazy(() => import('@/features/library/LibraryPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));

const page = (node: ReactNode) => <Suspense fallback={<FullPageLoader />}>{node}</Suspense>;

const inShell = (node: ReactNode) => (
  <Suspense
    fallback={
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    }
  >
    {node}
  </Suspense>
);

export const router = createBrowserRouter([
  { path: '/', element: page(<LandingPage />) },
  {
    element: <GuestOnly />,
    children: [
      { path: '/login', element: page(<LoginPage />) },
      { path: '/register', element: page(<RegisterPage />) },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        path: '/app',
        element: <AppShell />,
        children: [
          { index: true, element: inShell(<LibraryPage />) },
          { path: 'favourites', element: inShell(<LibraryPage view="favourites" />) },
          { path: 'archive', element: inShell(<LibraryPage view="archive" />) },
          { path: 'settings', element: inShell(<SettingsPage />) },
        ],
      },
    ],
  },
  { path: '*', element: page(<NotFoundPage />) },
]);
