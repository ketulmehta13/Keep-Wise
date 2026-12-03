import { Link } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { timeAgo } from '@/lib/format';
import { listArticles, removeArticles } from '@/lib/offline';
import { offlineSupported } from '@/lib/offline/db';
import { OFFLINE_LIMITS, useOfflineSettings, useOfflineState } from '@/lib/offline/state';
import { syncOffline, useOnline } from '@/lib/offline/sync';
import { formatBytes, useStorageUsage } from './useOfflineArticles';

/** Settings → Offline reading: on/off, how many articles, space used, update or remove. */
export function OfflineSettings() {
  const { enabled, limit, setEnabled, setLimit } = useOfflineSettings();
  const { ids, syncing, lastSyncAt, pending, error } = useOfflineState();
  const { data: usage } = useStorageUsage();
  const online = useOnline();

  if (!offlineSupported()) return <p className="text-sm text-ink-muted">This browser can’t store articles for offline reading.</p>;

  const toggle = (on: boolean) => {
    setEnabled(on);
    // Turning off removes copies on the next sync; do it now so the space frees up at once.
    if (!on) void listArticles().then((all) => removeArticles(all.map((a) => a.id)));
    else void syncOffline();
  };

  const clear = async () => {
    await removeArticles((await listArticles()).map((a) => a.id));
    toast.success('Offline copies removed from this device');
  };

  return (
    <div className="flex flex-col gap-4" id="offline">
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 size-4 accent-[var(--color-accent)]" checked={enabled} onChange={(e) => toggle(e.target.checked)} />
        <span>
          <span className="block font-medium">Keep unread articles on this device</span>
          <span className="block text-sm text-ink-muted">
            Read them with no connection. Highlights and reading position you add offline sync when you’re back online.
          </span>
        </span>
      </label>

      {enabled && (
        <label className="flex items-center gap-3 text-sm">
          <span>Newest unread to keep</span>
          <select
            className="rounded-lg border border-line bg-surface px-2 py-1.5"
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              void syncOffline();
            }}
          >
            {OFFLINE_LIMITS.map((n) => (
              <option key={n} value={n}>
                {n} articles
              </option>
            ))}
          </select>
        </label>
      )}

      <p className="text-sm text-ink-muted" aria-live="polite">
        {ids.size} {ids.size === 1 ? 'article' : 'articles'} on this device · {formatBytes(usage)} used
        {lastSyncAt ? ` · updated ${timeAgo(new Date(lastSyncAt))}` : ''}
        {pending > 0 ? ` · ${pending} ${pending === 1 ? 'change' : 'changes'} waiting to sync` : ''}
      </p>
      {error && <p className="text-sm text-danger">Last update failed: {error}</p>}

      <div className="flex flex-wrap gap-2">
        {enabled && (
          <Button variant="secondary" size="sm" loading={syncing} disabled={!online} onClick={() => void syncOffline()}>
            Update now
          </Button>
        )}
        <Button variant="ghost" size="sm" disabled={!ids.size} onClick={() => void clear()}>
          Remove offline copies
        </Button>
        <Link to="/app/offline" className="self-center text-sm text-accent hover:underline">
          See what’s downloaded
        </Link>
      </div>
      <p className="text-xs text-ink-muted">Offline copies are removed when you sign out. Images inside articles need a connection.</p>
    </div>
  );
}
