import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { Plus, Users } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Skeleton } from '@/components/ui/Skeleton';
import { useCollections } from './hooks';
import { useCollectionDrop } from './useCollectionDrop';
import type { Collection } from './types';
import { CollectionDialog } from './CollectionDialog';

export function SidebarCollections({ onNavigate }: { onNavigate?: () => void }) {
  const { data: collections, isPending, isError } = useCollections();
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  return (
    <div>
      <div className="flex items-center justify-between px-3 pb-1">
        <h2 className="font-sans text-xs font-semibold uppercase tracking-wider text-ink-muted">Collections</h2>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="-mr-2 grid size-9 place-items-center pointer-coarse:size-11 rounded-lg text-ink-muted hover:bg-sunken hover:text-ink"
          aria-label="New collection"
          title="New collection"
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
      </div>

      {isPending ? (
        <div className="flex flex-col gap-2 px-3 py-1" aria-hidden="true">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
        </div>
      ) : isError ? (
        <p className="px-3 text-sm text-danger">Couldn’t load collections.</p>
      ) : collections.length === 0 ? (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="mx-3 text-left text-sm text-ink-muted underline-offset-4 hover:text-accent hover:underline"
        >
          Create your first collection
        </button>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {collections.map((c) => (
            <SidebarCollection key={c.id} c={c} onNavigate={onNavigate} />
          ))}
        </ul>
      )}

      <CollectionDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(c) => {
          onNavigate?.();
          navigate(`/app/collections/${c.id}`);
        }}
      />
    </div>
  );
}

/** One sidebar link; also a drop target for dragged library cards. */
function SidebarCollection({ c, onNavigate }: { c: Collection; onNavigate?: () => void }) {
  const { isOver, dropProps } = useCollectionDrop(c);
  return (
    <li {...dropProps}>
      <NavLink
        to={`/app/collections/${c.id}`}
        onClick={onNavigate}
        className={({ isActive }) =>
          cn(
            'flex min-h-10 items-center gap-3 rounded-lg px-3 py-1.5 text-sm transition-colors',
            isActive ? 'bg-accent-soft font-medium text-accent' : 'text-ink-muted hover:bg-sunken hover:text-ink',
            isOver && 'bg-accent-soft text-accent ring-2 ring-accent',
          )
        }
      >
        <span className="grid size-[18px] shrink-0 place-items-center text-base leading-none" aria-hidden="true">
          {c.emoji || <span className="size-2.5 rounded-full" style={{ backgroundColor: c.color ?? 'currentColor' }} />}
        </span>
        <span className="min-w-0 flex-1 truncate">{c.name}</span>
        {c.memberCount > 1 && <Users className="size-3.5 shrink-0 text-ink-faint" aria-label="Shared" />}
        <span className="text-xs tabular-nums text-ink-faint">{c.itemCount}</span>
      </NavLink>
    </li>
  );
}
