import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { Plus, Users } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Skeleton } from '@/components/ui/Skeleton';
import { useCollections } from './hooks';
import { useCollectionDrop } from './useCollectionDrop';
import type { Collection } from './types';
import { CollectionDialog } from './CollectionDialog';

/** The Collections dropdown in the sidebar: your collections (drop targets for dragged cards) and "New collection". */
export function SidebarCollections({ onNavigate }: { onNavigate?: () => void }) {
  const { data: collections, isPending, isError } = useCollections();
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  return (
    <div className="ml-4 border-l border-line pl-2">
      {isPending ? (
        <div className="flex flex-col gap-2 px-3 py-1" aria-hidden="true">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      ) : isError ? (
        <p className="px-3 py-1 text-sm text-danger">Couldn’t load collections.</p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {collections.map((c) => (
            <SidebarCollection key={c.id} c={c} onNavigate={onNavigate} />
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => setCreating(true)}
        className="mt-0.5 flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left text-sm text-ink-muted transition-colors hover:bg-sunken hover:text-ink pointer-coarse:min-h-11"
      >
        <Plus className="size-[18px] shrink-0" aria-hidden="true" />
        New collection
      </button>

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
