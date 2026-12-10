import type { LibraryLayout } from '@/stores/ui.store';

/** 1 column on phones → 2 on tablets/laptops → 3 on desktops → 4 on wide monitors. */
export const ITEM_GRID = 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4';
/** List view: one card per row, same card component. */
const ITEM_LIST = 'flex flex-col gap-2.5';

export const itemListClass = (layout: LibraryLayout) => (layout === 'list' ? ITEM_LIST : ITEM_GRID);
