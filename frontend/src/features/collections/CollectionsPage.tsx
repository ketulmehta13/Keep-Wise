import { useState } from 'react';
import { Link } from 'react-router';
import { FolderPlus, Globe, Plus, Users } from 'lucide-react';
import { PageTransition } from '@/components/layout/PageTransition';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { useCollections } from './hooks';
import { CollectionDialog } from './CollectionDialog';
import { CollectionCover } from './CollectionCover';
import type { Collection } from './types';

function CollectionCard({ c }: { c: Collection }) {
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-shadow hover:shadow-md">
      <CollectionCover collection={c} className="aspect-[16/7] w-full" />
      <div className="flex items-start gap-3 p-4">
        {c.coverImages.length > 0 && c.emoji && (
          <span className="-mt-9 grid size-12 shrink-0 place-items-center rounded-xl border-2 border-surface bg-surface text-2xl shadow-sm" aria-hidden="true">
            {c.emoji}
          </span>
        )}
        <div className="min-w-0 flex-1">
        <h2 className="truncate font-sans text-base font-semibold">
          <Link
            to={`/app/collections/${c.id}`}
            className="after:absolute after:inset-0 after:rounded-2xl focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent"
          >
            {c.name}
          </Link>
        </h2>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
          <span>
            {c.itemCount} {c.itemCount === 1 ? 'item' : 'items'}
          </span>
          {c.role !== 'owner' && (
            <span className="inline-flex items-center gap-1">
              <Users className="size-3.5" aria-hidden="true" /> Shared with you
            </span>
          )}
          {c.isPublic && (
            <span className="inline-flex items-center gap-1">
              <Globe className="size-3.5" aria-hidden="true" /> Public
            </span>
          )}
        </p>
        {c.description && <p className="mt-2 line-clamp-2 text-sm text-ink-muted">{c.description}</p>}
        </div>
      </div>
    </article>
  );
}

/** All collections: your own and those shared with you. */
export default function CollectionsPage() {
  const query = useCollections();
  const [creating, setCreating] = useState(false);
  const own = query.data?.filter((c) => c.role === 'owner') ?? [];
  const shared = query.data?.filter((c) => c.role !== 'owner') ?? [];

  return (
    <PageTransition>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold sm:text-4xl">Collections</h1>
          <p className="mt-1 text-sm text-ink-muted">Group saves by project or topic, and share them with others.</p>
        </div>
        {query.data && query.data.length > 0 && (
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden="true" /> New collection
          </Button>
        )}
      </header>

      {query.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading collections">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-52 rounded-2xl" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState title="Couldn’t load your collections" error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : query.data.length === 0 ? (
        <EmptyState
          icon={FolderPlus}
          title="No collections yet"
          description="Collections keep related saves together — a trip, a project, recipes to try. You can share them with friends or publish a read-only page."
          action={
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" aria-hidden="true" /> Create your first collection
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-10">
          {own.length > 0 && (
            <section aria-labelledby="own-collections">
              <h2 id="own-collections" className="sr-only">
                Your collections
              </h2>
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {own.map((c) => (
                  <li key={c.id}>
                    <CollectionCard c={c} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {shared.length > 0 && (
            <section aria-labelledby="shared-collections">
              <h2 id="shared-collections" className="mb-3 font-sans text-sm font-semibold uppercase tracking-wider text-ink-muted">
                Shared with you
              </h2>
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {shared.map((c) => (
                  <li key={c.id}>
                    <CollectionCard c={c} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <CollectionDialog open={creating} onClose={() => setCreating(false)} />
    </PageTransition>
  );
}
