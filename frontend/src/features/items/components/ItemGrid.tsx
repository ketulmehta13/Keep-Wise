import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import { Button } from '@/components/ui/Button';
import type { LibraryLayout } from '@/stores/ui.store';
import { useItems } from '../hooks';
import type { Item, ItemFilters } from '../types';
import { ItemCard } from './ItemCard';
import { itemListClass } from './layout';

/** 1 column on phones → 2 on tablets/laptops → 3 on desktops → 4 on wide monitors. */
export const ITEM_GRID = 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4';

interface ItemGridProps {
  filters: ItemFilters;
  selection: Set<string>;
  selectionMode: boolean;
  onToggleSelect: (id: string) => void;
  onItemsChange?: (items: Item[]) => void;
  empty: ReactNode;
  layout?: LibraryLayout;
}

export function ItemGrid({ filters, selection, selectionMode, onToggleSelect, onItemsChange, empty, layout = 'grid' }: ItemGridProps) {
  const query = useItems(filters);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => onItemsChange?.(items), [items, onItemsChange]);

  // Infinite scroll: start loading the next page well before the user reaches the end.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '800px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (query.isPending) {
    return (
      <div className={itemListClass(layout)} aria-busy="true" aria-label="Loading items">
        {Array.from({ length: 6 }, (_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    );
  }

  if (query.isError) {
    return <ErrorState title="Couldn’t load your library" error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />;
  }

  if (!items.length) return <>{empty}</>;

  return (
    <>
      <p className="sr-only" aria-live="polite">
        {items.length} {items.length === 1 ? 'item' : 'items'} shown
      </p>
      <ul className={itemListClass(layout)}>
        {items.map((item) => (
          <li key={item.id} className="flex">
            <ItemCard
              item={item}
              selected={selection.has(item.id)}
              selectionMode={selectionMode}
              onToggleSelect={onToggleSelect}
              layout={layout}
            />
          </li>
        ))}
      </ul>
      <div ref={sentinel} className="h-px" aria-hidden="true" />
      {hasNextPage && (
        <div className="mt-8 flex justify-center">
          <Button variant="secondary" onClick={() => void fetchNextPage()} loading={isFetchingNextPage}>
            Load more
          </Button>
        </div>
      )}
    </>
  );
}
