import { Link } from 'react-router';
import { CloudOff, HardDriveDownload, RefreshCw } from 'lucide-react';
import { PageTransition } from '@/components/layout/PageTransition';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { Button, buttonClasses } from '@/components/ui/Button';
import { hostname, timeAgo } from '@/lib/format';
import { TypeIcon } from '@/features/items/components/TypeIcon';
import { useOfflineSettings, useOfflineState } from '@/lib/offline/state';
import { syncOffline, useOnline } from '@/lib/offline/sync';
import { useOfflineArticles } from './useOfflineArticles';

/** Articles kept on this device: readable on a flight or underground. */
export default function OfflinePage() {
  const online = useOnline();
  const enabled = useOfflineSettings((s) => s.enabled);
  const { syncing, lastSyncAt, pending } = useOfflineState();
  const { data: articles = [], isPending } = useOfflineArticles();

  return (
    <PageTransition>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold sm:text-4xl">Offline</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {online ? 'Your newest unread articles, kept on this device for when you lose your connection.' : 'You’re offline. These articles are on this device.'}
          </p>
        </div>
        {online && enabled && (
          <Button variant="secondary" size="sm" loading={syncing} onClick={() => void syncOffline()}>
            <RefreshCw className="size-4" aria-hidden="true" /> Update now
          </Button>
        )}
      </header>

      {(lastSyncAt || pending > 0) && (
        <p className="mb-4 text-xs text-ink-muted" aria-live="polite">
          {lastSyncAt ? `Updated ${timeAgo(new Date(lastSyncAt))}` : ''}
          {pending > 0 ? `${lastSyncAt ? ' · ' : ''}${pending} ${pending === 1 ? 'change' : 'changes'} waiting to sync` : ''}
        </p>
      )}

      {!enabled ? (
        <EmptyState
          icon={CloudOff}
          title="Offline reading is off"
          description="Turn it on to keep your newest unread articles on this device."
          action={
            <Link to="/app/settings#offline" className={buttonClasses('primary')}>
              Open settings
            </Link>
          }
        />
      ) : isPending ? (
        <Skeleton className="h-40 w-full rounded-2xl" />
      ) : !articles.length ? (
        <EmptyState
          icon={HardDriveDownload}
          title={online ? 'Nothing downloaded yet' : 'No articles on this device'}
          description={
            online
              ? 'Unread articles download in the background after they’re saved and processed. Check back in a moment.'
              : 'Next time you’re online, KeepWise will download your newest unread articles here.'
          }
        />
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
          {articles.map(({ item, content }) => (
            <li key={item.id}>
              <Link to={`/app/items/${item.id}/read`} className="group flex items-center gap-3 px-4 py-3 sm:px-5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sunken text-ink-muted">
                  <TypeIcon type={item.type} className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium group-hover:text-accent">{item.title || 'Untitled'}</span>
                  <span className="block truncate text-xs text-ink-muted">
                    {item.meta.siteName ?? hostname(item.url) ?? 'Note'}
                    {item.meta.readingTimeMin ? ` · ${item.meta.readingTimeMin} min` : ''}
                    {content.readingProgress > 0.02 ? ` · ${Math.round(content.readingProgress * 100)}% read` : ''}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PageTransition>
  );
}
