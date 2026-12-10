import { CalendarRange, SearchX, Sparkles, Type, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { EmptyState } from '@/components/ui/EmptyState';
import { Button } from '@/components/ui/Button';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { ItemCard } from '@/features/items/components/ItemCard';
import { ITEM_GRID } from '@/features/items/components/ItemGrid';
import { itemListClass } from '@/features/items/components/layout';
import { ErrorState } from '@/components/ui/ErrorState';
import { useLayoutStore } from '@/stores/ui.store';
import type { ItemFilters } from '@/features/items/types';
import { useSearch } from './hooks';
import type { SearchMode } from './api';

const noop = () => undefined;

interface SearchResultsProps {
  filters: ItemFilters & { q: string };
  mode: SearchMode;
  setParam: (key: string, value: string | null) => void;
}

/** Ranked results for the top-bar search: keywords + meaning, with any time phrase shown as a filter. */
export function SearchResults({ filters, mode, setParam }: SearchResultsProps) {
  const query = useSearch({ ...filters, mode });
  const data = query.data;
  const layout = useLayoutStore((s) => s.layout);

  return (
    <section aria-labelledby="search-heading">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 id="search-heading" className="mr-1 min-w-0 truncate font-sans text-base font-semibold">
          Results for “{filters.q}”
        </h2>
        {data?.query.dateLabel && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-sm text-accent">
            <CalendarRange className="size-3.5" aria-hidden="true" /> Saved: {data.query.dateLabel}
          </span>
        )}
        <div role="group" aria-label="Search mode" className="ml-auto flex rounded-xl border border-line bg-surface p-0.5">
          {(
            [
              ['hybrid', 'Smart', Sparkles],
              ['keyword', 'Exact words', Type],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setParam('mode', value === 'hybrid' ? null : value)}
              className={cn(
                'flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors pointer-coarse:h-10',
                mode === value ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink',
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" className="h-10" onClick={() => setParam('q', null)} aria-label="Clear search">
          <X className="size-4" aria-hidden="true" /> Clear
        </Button>
      </div>

      {query.isPending ? (
        <div className={ITEM_GRID} aria-busy="true" aria-label="Searching">
          {Array.from({ length: 3 }, (_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState title="Search didn’t finish" error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : !data?.items.length ? (
        <EmptyState
          icon={SearchX}
          title="Nothing found"
          description={
            mode === 'keyword'
              ? 'No items contain those exact words. Try Smart search to match by meaning.'
              : 'Try describing it differently, or remove a filter.'
          }
        />
      ) : (
        <>
          <p className="sr-only" aria-live="polite">
            {data.items.length} results
          </p>
          {!data.query.semantic && mode !== 'keyword' && (
            <p className="mb-3 text-sm text-ink-muted">Showing keyword matches — meaning-based search isn’t available right now.</p>
          )}
          <ul className={itemListClass(layout)}>
            {data.items.map((item) => (
              <li key={item.id} className="flex">
                <ItemCard item={item} selected={false} selectionMode={false} onToggleSelect={noop} layout={layout} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
