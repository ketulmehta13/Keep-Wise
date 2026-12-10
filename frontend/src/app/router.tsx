import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, useLocation } from 'react-router';
import { searchPageRedirect } from '@/lib/nav';
import { FullPageLoader, GuestOnly, RequireAuth } from '@/features/auth/RequireAuth';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { ITEM_GRID } from '@/features/items/components/layout';
import { RouteError } from './RouteError';

// Route-level code splitting. The signed-in app shell (sidebar, Save dialog, realtime,
// offline sync) is its own chunk too, so public pages (landing, login, shared
// collections) download only what they render.
const AppShell = lazy(() => import('@/components/layout/AppShell').then((m) => ({ default: m.AppShell })));
const LandingPage = lazy(() => import('@/pages/LandingPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));
const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const RegisterPage = lazy(() => import('@/features/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('@/features/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/features/auth/ResetPasswordPage'));
const LibraryPage = lazy(() => import('@/features/items/LibraryPage'));
const ItemDetailPage = lazy(() => import('@/features/items/ItemDetailPage'));
const TagsPage = lazy(() => import('@/features/tags/TagsPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
const ReaderPage = lazy(() => import('@/features/reader/ReaderPage'));
const CollectionsPage = lazy(() => import('@/features/collections/CollectionsPage'));
const TrashPage = lazy(() => import('@/features/trash/TrashPage'));
const OfflinePage = lazy(() => import('@/features/offline/OfflinePage'));
const AdminPage = lazy(() => import('@/features/admin/AdminPage'));
const ClipPage = lazy(() => import('@/pages/ClipPage'));
const SharePage = lazy(() => import('@/pages/SharePage'));
const PrivacyPage = lazy(() => import('@/pages/PrivacyPage'));
const InvitePage = lazy(() => import('@/pages/InvitePage'));
const PublicCollectionPage = lazy(() => import('@/pages/PublicCollectionPage'));

const page = (node: ReactNode) => <Suspense fallback={<FullPageLoader />}>{node}</Suspense>;

const inShell = (node: ReactNode) => (
  <Suspense
    fallback={
      <div className={ITEM_GRID} aria-busy="true" aria-label="Loading">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    }
  >
    {node}
  </Suspense>
);

function SearchPageRedirect() {
  const { search } = useLocation();
  return <Navigate to={searchPageRedirect(search)} replace />;
}

export const router = createBrowserRouter([
  {
    // Any page that crashes shows a friendly screen (and is reported) instead of a blank page.
    errorElement: <RouteError />,
    children: [
      { path: '/', element: page(<LandingPage />) },
      { path: '/invite/:token', element: page(<InvitePage />) },
      { path: '/privacy', element: page(<PrivacyPage />) },
      { path: '/c/:slug', element: page(<PublicCollectionPage />) },
      {
        element: <GuestOnly />,
        children: [
          { path: '/login', element: page(<LoginPage />) },
          { path: '/register', element: page(<RegisterPage />) },
          { path: '/forgot-password', element: page(<ForgotPasswordPage />) },
        ],
      },
      // Public: opening an emailed link while signed in must still work.
      { path: '/reset-password', element: page(<ResetPasswordPage />) },
      {
        element: <RequireAuth />,
        children: [
          // The bookmarklet / extension popup: no sidebar or tab bar.
          { path: '/app/clip', element: page(<ClipPage />) },
          {
            path: '/app',
            element: page(<AppShell />),
            children: [
              {
                // Errors inside the app keep the sidebar and tab bar usable.
                errorElement: <RouteError inShell />,
                children: [
                  { index: true, element: inShell(<LibraryPage />) },
                  { path: 'favourites', element: inShell(<LibraryPage view="favourites" />) },
                  { path: 'archive', element: inShell(<LibraryPage view="archive" />) },
                  // The Search page was removed; its links open the Library filtered by the same words.
                  { path: 'search', element: <SearchPageRedirect /> },
                  { path: 'collections', element: inShell(<CollectionsPage />) },
                  { path: 'collections/:collectionId', element: inShell(<LibraryPage view="collection" />) },
                  { path: 'items/:itemId', element: inShell(<ItemDetailPage />) },
                  { path: 'items/:itemId/read', element: inShell(<ReaderPage />) },
                  { path: 'tags', element: inShell(<TagsPage />) },
                  // Ask My Library was removed; old links land on the Library.
                  { path: 'ask', element: <Navigate to="/app" replace /> },
                  { path: 'share', element: inShell(<SharePage />) },
                  // Highlight review was removed; old links land on the Library.
                  { path: 'review', element: <Navigate to="/app" replace /> },
                  { path: 'trash', element: inShell(<TrashPage />) },
                  { path: 'offline', element: inShell(<OfflinePage />) },
                  { path: 'admin', element: inShell(<AdminPage />) },
                  { path: 'settings', element: inShell(<SettingsPage />) },
                ],
              },
            ],
          },
        ],
      },
      { path: '*', element: page(<NotFoundPage />) },
    ],
  },
]);
