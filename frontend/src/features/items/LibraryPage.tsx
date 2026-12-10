import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { AnimatePresence } from 'framer-motion';
import {
  Archive,
  BookmarkPlus,
  CheckSquare,
  FolderSearch,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Share2,
  SearchX,
  Star,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { PageTransition } from '@/components/layout/PageTransition';
import { EmptyState } from '@/components/ui/EmptyState';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { cn } from '@/lib/cn';
import { ApiError } from '@/lib/api';
import { useLayoutStore, useUiStore } from '@/stores/ui.store';
import { ErrorState } from '@/components/ui/ErrorState';
import { GettingStarted, SamplesBanner, WelcomePanel } from '@/features/onboarding/Onboarding';
import { useMe } from '@/features/auth/hooks';
import { useCollection, useDeleteCollection } from '@/features/collections/hooks';
import { CollectionDialog } from '@/features/collections/CollectionDialog';
import { canEdit, type Collection } from '@/features/collections/types';
import { useItemCounts } from './hooks';
import { QuickAdd } from './components/QuickAdd';
import { FilterBar } from './components/FilterBar';
import { ItemGrid } from './components/ItemGrid';
import { BulkBar } from './components/BulkBar';
import { LIST_SORTS, type Item, type ItemFilters, type ItemType } from './types';
import { ShareDialog } from '@/features/sharing/ShareDialog';
import { CollectionCover } from '@/features/collections/CollectionCover';
import { RemindersCard } from '@/features/reminders/RemindersCard';
import { ResurfaceCard } from '@/features/discover/ResurfaceCard';
import { DailyReviewCard } from '@/features/review/DailyReviewCard';
import { CollectionSuggestions } from '@/features/discover/CollectionSuggestions';

type View = 'all' | 'favourites' | 'archive' | 'collection';

const VIEWS: Record<Exclude<View, 'collection'>, { title: string; icon: LucideIcon; empty: string; hint: string }> = {
  all: {
    title: 'Library',
    icon: BookmarkPlus,
    empty: 'Nothing saved yet',
    hint: 'Click Save (or press “n”) to add a link, a note, a screenshot or a PDF.',
  },
  favourites: {
    title: 'Favourites',
    icon: Star,
    empty: 'No favourites yet',
    hint: 'Tap the star on anything you come back to and it’ll gather here.',
  },
  archive: {
    title: 'Archive',
    icon: Archive,
    empty: 'Archive is empty',
    hint: 'Archived items stay searchable but out of your way.',
  },
};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** YYYY-MM-DD for N days ago — stable for the whole day so the query key doesn't churn. */
function dayStart(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export default function LibraryPage({ view = 'all' }: { view?: View }) {
  const { collectionId } = useParams();
  const [params, setParams] = useSearchParams();
  const collection = useCollection(view === 'collection' ? collectionId : undefined);
  const { data: counts } = useItemCounts();

  const setParam = useCallback(
    (key: string, value: string | null) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value) next.set(key, value);
          else next.delete(key);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  const filters = useMemo<ItemFilters>(() => {
    const days = Number(params.get('days'));
    return {
      collectionId: view === 'collection' ? collectionId : undefined,
      favourite: view === 'favourites' ? true : undefined,
      archived: view === 'archive' ? true : undefined,
      type: (params.get('type') as ItemType | null) ?? undefined,
      tag: params.get('tag') ?? undefined,
      read: (params.get('read') as ItemFilters['read'] | null) ?? undefined,
      q: params.get('q') ?? undefined,
      sort: LIST_SORTS.find((v) => v === params.get('sort')),
      from: days > 0 ? dayStart(days) : undefined,
    };
  }, [view, collectionId, params]);

  if (view === 'collection' && collection.isError && !(collection.error instanceof ApiError && collection.error.status === 404)) {
    return (
      <ErrorState
        title="Couldn’t load this collection"
        error={collection.error}
        onRetry={() => void collection.refetch()}
        retrying={collection.isFetching}
      />
    );
  }

  if (view === 'collection' && collection.isError) {
    return (
      <EmptyState
        icon={FolderSearch}
        title="Collection not found"
        description="It may have been deleted, or you no longer have access."
        action={
          <Link to="/app" className={buttonClasses('secondary')}>
            Back to library
          </Link>
        }
      />
    );
  }

  const writable = view !== 'collection' || (collection.data ? canEdit(collection.data) : false);
  const home = view === 'all' && !params.toString();
  // A brand-new, empty library gets the welcome screen with one clear action instead.
  const firstRun = home && counts?.all === 0;
  // Library pages use the sidebar's Save button; a collection keeps its own box that saves straight into it.
  const showQuickAdd = view === 'collection' && writable && !firstRun;

  return (
    <PageTransition>
      {view === 'collection' ? (
        <CollectionHeader collection={collection.data} />
      ) : (
        <ViewHeader view={view} />
      )}

      {showQuickAdd && (
        <div className="mb-6">
          <QuickAdd collectionId={view === 'collection' ? collectionId : undefined} />
        </div>
      )}

      {/* The welcome screen is step one; the checklist takes over once something is saved. */}
      {home && !firstRun && (
        <>
          <GettingStarted />
          <SamplesBanner />
        </>
      )}

      {firstRun ? (
        <WelcomePanel />
      ) : (
        <>
          {home && (
            <>
              <RemindersCard />
              <DailyReviewCard />
              <ResurfaceCard />
              <CollectionSuggestions />
            </>
          )}

          {/* Keyed by filters so selection resets whenever the visible set changes. */}
          <LibraryBody key={JSON.stringify(filters)} view={view} filters={filters} params={params} setParam={setParam} writable={writable} />
        </>
      )}
    </PageTransition>
  );
}

function ViewHeader({ view }: { view: Exclude<View, 'collection'> }) {
  const { data: user } = useMe();
  const { data: counts } = useItemCounts();
  const v = VIEWS[view];
  const setSaveOpen = useUiStore((s) => s.setSaveOpen);

  return (
    <header className="mb-6 flex items-end justify-between gap-4">
      <div className="min-w-0">
        {view === 'all' && user && (
          <p className="text-sm text-ink-muted">
            {greeting()}, {user.name.split(' ')[0]}
          </p>
        )}
        <h1 className="text-3xl font-semibold sm:text-4xl">{v.title}</h1>
        {view === 'all' && counts && counts.all > 0 && (
          <p className="mt-1 text-sm text-ink-muted">
            {counts.all} saved · {counts.unread} unread
          </p>
        )}
      </div>
      {/* Save, opposite the title (the sidebar button and "n" do the same). Not in Archive. */}
      {view !== 'archive' && (
        <Button size="lg" className="shrink-0 max-sm:h-11 max-sm:px-4" onClick={() => setSaveOpen(true)} aria-keyshortcuts="n">
          <Plus className="size-5" aria-hidden="true" /> Save
        </Button>
      )}
    </header>
  );
}

function CollectionHeader({ collection }: { collection: Collection | undefined }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const del = useDeleteCollection();
  const navigate = useNavigate();

  if (!collection) {
    return (
      <header className="mb-6" aria-busy="true">
        <Skeleton className="h-10 w-64 max-w-full" />
      </header>
    );
  }

  return (
    <>
      {(collection.coverImages.length > 0 || collection.color) && (
        <CollectionCover collection={{ ...collection, emoji: null }} width={1100} eager className="mb-5 h-28 w-full rounded-2xl sm:h-40" />
      )}
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sunken text-2xl"
          style={collection.color && !collection.emoji ? { backgroundColor: collection.color } : undefined}
          aria-hidden="true"
        >
          {collection.emoji}
        </span>
        <div className="min-w-0">
          <h1 className="break-words text-3xl font-semibold sm:text-4xl">{collection.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
            <span>
              {collection.itemCount} {collection.itemCount === 1 ? 'item' : 'items'}
            </span>
            {collection.role !== 'owner' && (
              <span className="inline-flex items-center gap-1">
                <Users className="size-3.5" aria-hidden="true" /> Shared with you · {collection.role}
              </span>
            )}
          </p>
          {collection.description && <p className="mt-2 max-w-2xl text-ink-muted">{collection.description}</p>}
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" onClick={() => setSharing(true)} className="h-10">
          <Share2 className="size-4" aria-hidden="true" /> Share
        </Button>
        {canEdit(collection) && (
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)} className="h-10">
            <Pencil className="size-4" aria-hidden="true" /> Edit
          </Button>
        )}
        {collection.role === 'owner' && (
          <Button variant="ghost" size="sm" onClick={() => setDeleting(true)} className="h-10 text-danger hover:text-danger">
            <Trash2 className="size-4" aria-hidden="true" /> Delete
          </Button>
        )}
      </div>

      <CollectionDialog open={editing} onClose={() => setEditing(false)} collection={collection} />
      <ShareDialog open={sharing} onClose={() => setSharing(false)} collectionId={collection.id} name={collection.name} />
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title={`Delete “${collection.name}”?`}
        message="The collection is removed but its items stay in your library."
        confirmLabel="Delete collection"
        danger
        loading={del.isPending}
        onConfirm={() =>
          del.mutate(collection.id, {
            onSuccess: () => {
              toast.success('Collection deleted');
              navigate('/app', { replace: true });
            },
            onError: (err) => toast.error(err.message),
          })
        }
      />
    </header>
    </>
  );
}

interface LibraryBodyProps {
  view: View;
  writable: boolean;
  filters: ItemFilters;
  params: URLSearchParams;
  setParam: (key: string, value: string | null) => void;
}

function LibraryBody({ view, filters, params, setParam, writable }: LibraryBodyProps) {
  const setSaveOpen = useUiStore((s) => s.setSaveOpen);
  const layout = useLayoutStore((s) => s.layout);
  const setLayout = useLayoutStore((s) => s.setLayout);
  const [selection, setSelection] = useState<Set<string>>(() => new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [visible, setVisible] = useState<Item[]>([]);
  const active = selectionMode || selection.size > 0;

  const toggle = useCallback((id: string) => {
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    setSelection(new Set());
    setSelectionMode(false);
  }, []);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) clear();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, clear]);

  const hasFilters = Boolean(filters.type || filters.tag || filters.read || filters.q || filters.from);
  const allSelected = visible.length > 0 && visible.every((i) => selection.has(i.id));

  const empty = hasFilters ? (
    <EmptyState
      icon={SearchX}
      title="No matches"
      description="Nothing here fits those filters."
      action={
        <Button
          variant="secondary"
          onClick={() => ['type', 'tag', 'read', 'q', 'days'].forEach((k) => setParam(k, null))}
        >
          Clear filters
        </Button>
      }
    />
  ) : view === 'collection' ? (
    <EmptyState
      icon={BookmarkPlus}
      title="This collection is empty"
      description={
        writable
          ? 'Save something here, or select items in your library and move them in.'
          : 'Nothing has been added yet. New items will appear here as soon as someone saves them.'
      }
      action={
        writable ? (
          <Button onClick={() => setSaveOpen(true)}>
            <Plus className="size-4" aria-hidden="true" /> Save to this collection
          </Button>
        ) : undefined
      }
    />
  ) : (
    <EmptyState icon={VIEWS[view].icon} title={VIEWS[view].empty} description={VIEWS[view].hint} />
  );

  return (
    <>
      {/* Type chips, filters, sort, layout and Select: one row on wide screens. */}
      <div className="mb-4">
        <FilterBar
          params={params}
          setParam={setParam}
          actions={
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Layout" className="flex rounded-lg border border-line bg-surface p-0.5">
            {(
              [
                ['grid', 'Grid view', LayoutGrid],
                ['list', 'List view', List],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                aria-pressed={layout === value}
                aria-label={label}
                title={label}
                onClick={() => setLayout(value)}
                className={cn(
                  'grid size-9 place-items-center rounded-md transition-colors pointer-coarse:size-10',
                  layout === value ? 'bg-sunken text-ink' : 'text-ink-muted hover:text-ink',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </button>
            ))}
          </div>
          {active && visible.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-10"
              onClick={() => setSelection(allSelected ? new Set() : new Set(visible.map((i) => i.id)))}
            >
              {allSelected ? 'Select none' : 'Select all'}
            </Button>
          )}
          <Button
            variant={active ? 'secondary' : 'ghost'}
            size="sm"
            className="h-10"
            aria-pressed={active}
            onClick={() => (active ? clear() : setSelectionMode(true))}
          >
            <CheckSquare className="size-4" aria-hidden="true" />
            {active ? 'Done' : 'Select'}
          </Button>
        </div>
          }
        />
      </div>
      {(filters.q || filters.tag) && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {filters.q && <ActiveChip label={`“${filters.q}”`} kind="Search" onClear={() => setParam('q', null)} />}
          {filters.tag && <ActiveChip label={`#${filters.tag}`} kind="Tag" onClear={() => setParam('tag', null)} />}
        </div>
      )}

      <div className={cn(active && 'pb-28')}>
        <ItemGrid
          layout={layout}
          filters={filters}
          selection={selection}
          selectionMode={active}
          onToggleSelect={toggle}
          onItemsChange={setVisible}
          empty={empty}
        />
      </div>

      <AnimatePresence>
        {selection.size > 0 && <BulkBar ids={[...selection]} archived={view === 'archive'} onDone={clear} />}
      </AnimatePresence>
    </>
  );
}

function ActiveChip({ kind, label, onClear }: { kind: string; label: string; onClear: () => void }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-accent/40 bg-accent-soft py-1 pl-3 pr-1 text-sm text-accent">
      <span className="text-xs font-medium uppercase tracking-wide opacity-80">{kind}</span>
      <span className="truncate font-medium">{label}</span>
      <button
        type="button"
        onClick={onClear}
        className="grid size-7 place-items-center rounded-full hover:bg-accent/15"
        aria-label={`Clear ${kind.toLowerCase()} filter`}
      >
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </span>
  );
}
