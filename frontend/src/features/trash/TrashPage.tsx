import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageTransition } from '@/components/layout/PageTransition';
import { Button, buttonClasses } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { TypeIcon } from '@/features/items/components/TypeIcon';
import { hostname, timeAgo } from '@/lib/format';
import { useEmptyTrash, usePurgeItems, useRestoreItems, useTrash, type TrashItem } from './api';

function daysLeft(purgeAt: string): number {
  return Math.max(0, Math.ceil((new Date(purgeAt).getTime() - Date.now()) / 86_400_000));
}

/** Recently deleted items: restore them, or delete them for good. Emptied automatically after 30 days. */
export default function TrashPage() {
  const { data, isPending, isError, error, refetch } = useTrash();
  const navigate = useNavigate();
  const restore = useRestoreItems();
  const purge = usePurgeItems();
  const empty = useEmptyTrash();
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [forever, setForever] = useState<TrashItem | null>(null);
  const items = data?.items ?? [];

  const doRestore = (item: TrashItem) =>
    restore.mutate([item.itemId], {
      onSuccess: () => toast.success('Restored', { action: { label: 'Open', onClick: () => navigate(`/app/items/${item.itemId}`) } }),
      onError: (e) => toast.error(e.message),
    });

  return (
    <PageTransition>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold sm:text-4xl">Trash</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Deleted items stay here for {data?.retentionDays ?? 30} days, then they’re removed for good.
          </p>
        </div>
        {items.length > 0 && (
          <Button variant="secondary" className="h-10 text-danger hover:text-danger" onClick={() => setConfirmEmpty(true)}>
            <Trash2 className="size-4" aria-hidden="true" /> Empty Trash
          </Button>
        )}
      </header>

      {isPending ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : isError ? (
        <EmptyState
          icon={Trash2}
          title="Couldn’t load the Trash"
          description={error.message}
          action={
            <Button variant="secondary" onClick={() => void refetch()}>
              Try again
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Trash2}
          title="Trash is empty"
          description="When you delete something, it waits here for a while so you can change your mind."
          action={
            <Link to="/app" className={buttonClasses('secondary')}>
              Back to your library
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Deleted items">
          {items.map((item) => {
            const left = daysLeft(item.purgeAt);
            return (
              <li key={item.itemId} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3 sm:flex-nowrap sm:p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-sunken text-ink-muted" aria-hidden="true">
                  <TypeIcon type={item.type} className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.title}</p>
                  <p className="truncate text-xs text-ink-muted">
                    {[item.siteName ?? hostname(item.url), `deleted ${timeAgo(item.deletedAt)}`, left === 0 ? 'removed today' : `${left} day${left === 1 ? '' : 's'} left`]
                      .filter(Boolean)
                      .join(' · ')}
                    {item.highlightCount > 0 && ` · ${item.highlightCount} highlight${item.highlightCount === 1 ? '' : 's'}`}
                    {!item.owned && ' · from a shared collection'}
                  </p>
                </div>
                <div className="ml-auto flex shrink-0 gap-2">
                  <Button variant="secondary" size="sm" className="h-9" onClick={() => doRestore(item)} disabled={restore.isPending}>
                    <RotateCcw className="size-4" aria-hidden="true" /> Restore
                  </Button>
                  <Button variant="ghost" size="sm" className="h-9 text-danger hover:text-danger" onClick={() => setForever(item)}>
                    Delete forever
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={confirmEmpty}
        onClose={() => setConfirmEmpty(false)}
        title="Empty the Trash?"
        message={`${items.length} item${items.length === 1 ? '' : 's'} and any uploaded files will be removed for good. This can’t be undone.`}
        confirmLabel="Empty Trash"
        danger
        loading={empty.isPending}
        onConfirm={() =>
          empty.mutate(undefined, {
            onSuccess: (r) => {
              toast.success(`Deleted ${r.deleted} item${r.deleted === 1 ? '' : 's'} for good`);
              setConfirmEmpty(false);
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
      <ConfirmDialog
        open={forever !== null}
        onClose={() => setForever(null)}
        title="Delete forever?"
        message={`“${forever?.title ?? ''}” and any uploaded file will be removed for good. This can’t be undone.`}
        confirmLabel="Delete forever"
        danger
        loading={purge.isPending}
        onConfirm={() =>
          forever &&
          purge.mutate([forever.itemId], {
            onSuccess: () => {
              toast.success('Deleted for good');
              setForever(null);
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </PageTransition>
  );
}
