// Drag and drop of library items onto collections. Pure helpers, so they're testable.

/** Our own drag type, so drops of links or files from elsewhere are ignored. */
export const ITEMS_MIME = 'application/x-keepwise-items';

const ID = /^[0-9a-f]{24}$/i;

/** The ids a drag carries: every selected item when the dragged card is selected, else just it. */
export function dragIds(id: string, selected: boolean, selection: ReadonlySet<string> | undefined): string[] {
  return selected && selection?.has(id) ? [...selection] : [id];
}

export const encodeDragIds = (ids: string[]) => JSON.stringify({ ids });

export function decodeDragIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { ids?: unknown };
    return Array.isArray(parsed.ids) ? [...new Set(parsed.ids.filter((x): x is string => typeof x === 'string' && ID.test(x)))].slice(0, 500) : [];
  } catch {
    return [];
  }
}

/** Whether a drag (by its types, readable during dragover) carries our items. */
export const carriesItems = (types: readonly string[]) => types.includes(ITEMS_MIME);

/** "Moved 3 items to Trips", noting any private notes that stayed out. */
export function moveMessage(requested: number, moved: number, name: string): string {
  const what = moved === 1 ? '1 item' : `${moved} items`;
  const skipped = requested - moved;
  if (moved === 0) return `Private notes can’t go into collections`;
  return `Moved ${what} to “${name}”${skipped > 0 ? ` (${skipped} private ${skipped === 1 ? 'note stays' : 'notes stay'} out)` : ''}`;
}
