/* Layout maths for the virtualised library. Pure (no React), so it's unit-tested. */

/** Must match ITEM_GRID in layout.ts: 1 → sm 2 → xl 3 → 2xl 4 columns (viewport widths). */
export function columnsFor(viewportWidth: number, layout: 'grid' | 'list'): number {
  if (layout === 'list') return 1;
  if (viewportWidth >= 1536) return 4;
  if (viewportWidth >= 1280) return 3;
  if (viewportWidth >= 640) return 2;
  return 1;
}

export const rowCount = (items: number, columns: number) => Math.ceil(items / Math.max(1, columns));

/**
 * Where focus goes for a navigation key in a `columns`-wide grid of `count` items,
 * or null when the key isn't a navigation key. `pageRows` rows per PageUp/PageDown.
 */
export function nextIndex(key: string, index: number, columns: number, count: number, pageRows = 3): number | null {
  if (count <= 0) return null;
  const last = count - 1;
  const clamp = (i: number) => Math.min(last, Math.max(0, i));
  switch (key) {
    case 'ArrowRight':
      return clamp(index + 1);
    case 'ArrowLeft':
      return clamp(index - 1);
    case 'ArrowDown':
      return index + columns <= last ? index + columns : index;
    case 'ArrowUp':
      return index - columns >= 0 ? index - columns : index;
    case 'PageDown':
      return clamp(index + columns * pageRows);
    case 'PageUp':
      return clamp(index - columns * pageRows);
    case 'Home':
      return 0;
    case 'End':
      return last;
    default:
      return null;
  }
}
