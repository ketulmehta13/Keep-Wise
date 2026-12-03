import { Link, useLocation } from 'react-router';
import { WifiOff } from 'lucide-react';
import { useOfflineState } from '@/lib/offline/state';
import { useOnline } from '@/lib/offline/sync';

/** Shown while there's no connection: says what still works and where to find it. */
export function OfflineBanner() {
  const online = useOnline();
  const count = useOfflineState((s) => s.ids.size);
  const { pathname } = useLocation();
  if (online) return null;

  return (
    <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line bg-sunken px-4 py-2.5 text-sm">
      <WifiOff className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
      <span className="flex-1">
        You’re offline.{' '}
        {count ? `${count} ${count === 1 ? 'article is' : 'articles are'} available to read on this device.` : 'Nothing is downloaded on this device yet.'}
      </span>
      {count > 0 && pathname !== '/app/offline' && (
        <Link to="/app/offline" className="font-medium text-accent hover:underline">
          Open offline articles
        </Link>
      )}
    </div>
  );
}
