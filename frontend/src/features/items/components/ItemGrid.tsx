import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useWindowVirtualizer, type VirtualItem } from '@tanstack/react-virtual';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import type { LibraryLayout } from '@/stores/ui.store';
import { useItems } from '../hooks';
import type { Item, ItemFilters } from '../types';
import { ItemCard } from './ItemCard';
import { itemListClass } from './layout';
import { columnsFor, nextIndex, rowCount } from './gridNav';

interface ItemGridProps {
  filters: ItemFilters;
  selection: Set<string>;
  selectionMode: boolean;
  onToggleSelect: (id: string) => void;
  onItemsChange?: (items: Item[]) => void;
  empty: ReactNode;
  layout?: LibraryLayout;
}

/** Gap between rows: matches gap-4 (grid) / gap-2.5 (list) in layout.ts. */
const ROW_GAP = { grid: 16, list: 10 } as const;
/** First guess at a row's height before it's measured. */
const ESTIMATE = { grid: 330, list: 96 } as const;
/** Rows rendered beyond the viewport, above and below. */
const OVERSCAN = 4;
/** Start loading the next page this many rows before the end. */
const PREFETCH_ROWS = 6;

/**
 * Where each list was scrolled to, and its measured row heights, so going back from an
 * item to the library lands exactly where you were (the list is rebuilt from the cache).
 */
const scrollMemory = new Map<string, { offset: number; measurements: ReturnType<ReturnType<typeof useWindowVirtualizer>['takeSnapshot']> | undefined }>();

function useViewportColumns(layout: LibraryLayout): number {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth));
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return columnsFor(width, layout);
}

/**
 * The library list, virtualised: only the rows near the viewport are in the DOM, so
 * thousands of items scroll smoothly. Rows of 1–4 cards follow the same breakpoints as
 * the CSS grid; arrow keys move between cards; pages load as you near the end.
 */
export function ItemGrid({ filters, selection, selectionMode, onToggleSelect, onItemsChange, empty, layout = 'grid' }: ItemGridProps) {
  const query = useItems(filters);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);

  useEffect(() => onItemsChange?.(items), [items, onItemsChange]);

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
    <VirtualRows
      memoryKey={JSON.stringify([filters, layout])}
      items={items}
      layout={layout}
      selection={selection}
      selectionMode={selectionMode}
      onToggleSelect={onToggleSelect}
      hasNextPage={Boolean(hasNextPage)}
      isFetchingNextPage={isFetchingNextPage}
      fetchNextPage={fetchNextPage}
    />
  );
}

interface VirtualRowsProps {
  memoryKey: string;
  items: Item[];
  layout: LibraryLayout;
  selection: Set<string>;
  selectionMode: boolean;
  onToggleSelect: (id: string) => void;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<unknown>;
}

function VirtualRows({ memoryKey, items, layout, selection, selectionMode, onToggleSelect, hasNextPage, isFetchingNextPage, fetchNextPage }: VirtualRowsProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const columns = useViewportColumns(layout);
  const rows = rowCount(items.length, columns);
  const remembered = scrollMemory.get(memoryKey);

  // Distance from the top of the page to the list, so window scroll maps onto rows.
  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    const measure = () => {
      const el = listRef.current;
      if (el) setScrollMargin(el.getBoundingClientRect().top + window.scrollY);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);

  const virtualizer = useWindowVirtualizer({
    count: rows,
    estimateSize: () => ESTIMATE[layout] + ROW_GAP[layout],
    overscan: OVERSCAN,
    scrollMargin,
    initialOffset: remembered?.offset ?? 0,
    initialMeasurementsCache: remembered?.measurements,
  });

  // Back from an item: return to the same spot (the rows come from the query cache).
  useLayoutEffect(() => {
    if (remembered && remembered.offset > 0) window.scrollTo({ top: remembered.offset });
    // Only on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(
    () => () => {
      scrollMemory.set(memoryKey, { offset: window.scrollY, measurements: virtualizer.takeSnapshot() });
    },
    [memoryKey, virtualizer],
  );

  const virtualRows = virtualizer.getVirtualItems();
  const lastRendered = virtualRows.at(-1)?.index ?? 0;

  // Infinite loading: fetch the next page while the end is still a few rows away.
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && lastRendered >= rows - PREFETCH_ROWS) void fetchNextPage();
  }, [lastRendered, rows, hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Arrow keys / Home / End / Page keys move focus between cards, scrolling as needed.
  const focusIndex = useCallback(
    (index: number) => {
      virtualizer.scrollToIndex(Math.floor(index / columns), { align: 'auto' });
      const tryFocus = (attempt: number) => {
        const link = listRef.current?.querySelector<HTMLAnchorElement>(`[data-index="${index}"] h3 a`);
        if (link) link.focus({ preventScroll: true });
        else if (attempt < 10) requestAnimationFrame(() => tryFocus(attempt + 1));
      };
      requestAnimationFrame(() => tryFocus(0));
    },
    [virtualizer, columns],
  );

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const target = e.target as HTMLElement;
    // Only when a card's title link has focus (menus and buttons keep their own keys).
    if (target.tagName !== 'A' || !target.closest('h3')) return;
    const from = Number(target.closest<HTMLElement>('[data-index]')?.dataset.index);
    if (!Number.isInteger(from)) return;
    const to = nextIndex(e.key, from, columns, items.length);
    if (to === null || to === from) return;
    e.preventDefault();
    focusIndex(to);
    if (to >= items.length - columns * 2 && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  };

  const gap = ROW_GAP[layout];
  const renderRow = (row: VirtualItem) => {
    const start = row.index * columns;
    const rowItems = items.slice(start, start + columns);
    return (
      <div
        key={row.key}
        data-row={row.index}
        ref={virtualizer.measureElement}
        // Hovered/focused rows sit above their neighbours so the summary popover isn't covered;
        // a row with an open ⋯ menu stays above them all so the menu is never hidden.
        role="none"
        className="absolute inset-x-0 top-0 hover:z-10 focus-within:z-10 has-[[aria-expanded=true]]:z-20"
        style={{ transform: `translateY(${row.start - virtualizer.options.scrollMargin}px)`, paddingBottom: gap }}
      >
        <div
          role="none"
          className={cn(layout === 'list' ? 'flex flex-col' : 'grid gap-4')}
          style={layout === 'grid' ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}
        >
          {rowItems.map((item, i) => (
            <div key={item.id} role="listitem" data-index={start + i} className="flex" aria-setsize={items.length} aria-posinset={start + i + 1}>
              <ItemCard
                item={item}
                selected={selection.has(item.id)}
                dragSelection={selection.has(item.id) ? selection : undefined}
                selectionMode={selectionMode}
                onToggleSelect={onToggleSelect}
                layout={layout}
              />
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <>
      <p className="sr-only" aria-live="polite">
        {items.length} {items.length === 1 ? 'item' : 'items'} loaded{hasNextPage ? ', more load as you scroll' : ''}. Use the arrow keys to move between items.
      </p>
      {/* Rows are absolutely positioned; wrappers are role="none" so the cards form one list. */}
      <div ref={listRef} role="list" onKeyDown={onKeyDown} className="relative" style={{ height: virtualizer.getTotalSize() }} aria-label="Items">
        {virtualRows.map(renderRow)}
      </div>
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
