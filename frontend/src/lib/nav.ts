// Navigation structure. Pure data and helpers (no React) so Node's test runner can import it.

export type MainNavKey = 'save' | 'library' | 'collections';

/** The main sections, in order. "save" is a button that opens the Save dialog, not a route. */
export const MAIN_NAV: ReadonlyArray<{ key: MainNavKey; label: string; to?: string }> = [
  { key: 'save', label: 'Save' },
  { key: 'library', label: 'Library', to: '/app' },
  { key: 'collections', label: 'Collections', to: '/app/collections' },
];

export type LibraryViewKey = 'favourites' | 'archive' | 'tags';

/** The Library's other pages, listed under Library in the sidebar. */
export const LIBRARY_VIEWS: ReadonlyArray<{ key: LibraryViewKey; label: string; to: string }> = [
  { key: 'favourites', label: 'Favourites', to: '/app/favourites' },
  { key: 'archive', label: 'Archive', to: '/app/archive' },
  { key: 'tags', label: 'Tags', to: '/app/tags' },
];

/** In the sidebar, Library is current on the main list and item pages; Favourites, Archive and Tags highlight themselves. */
export function isSidebarLibraryActive(pathname: string): boolean {
  const path = pathname.replace(/\/$/, '') || '/';
  return /^\/app(\/items\/[^/]+(\/read)?)?$/.test(path);
}

/** Whether a main nav item is the current section. Library covers its tabs and item pages. */
export function isActiveSection(key: MainNavKey, pathname: string): boolean {
  const path = pathname.replace(/\/$/, '') || '/';
  switch (key) {
    case 'library':
      return /^\/app(\/(favourites|archive|tags|items\/[^/]+(\/read)?))?$/.test(path);
    case 'collections':
      return /^\/app\/collections(\/[^/]+)?$/.test(path);
    default:
      return false;
  }
}

export type MoreMenuKey = 'offline' | 'trash' | 'import' | 'sharing' | 'privacy' | 'settings' | 'admin';

/** Everything that isn't main navigation lives in the account ("More") menu. Admin only for admins. */
export function moreMenu(role: 'user' | 'admin' | undefined): Array<{ key: MoreMenuKey; label: string; to: string }> {
  const items: Array<{ key: MoreMenuKey; label: string; to: string }> = [
    { key: 'offline', label: 'Offline reading', to: '/app/offline' },
    { key: 'trash', label: 'Trash', to: '/app/trash' },
    { key: 'import', label: 'Import & export', to: '/app/settings#import' },
    { key: 'sharing', label: 'Public & shared collections', to: '/app/settings#sharing' },
    { key: 'privacy', label: 'Privacy', to: '/app/settings#privacy' },
    { key: 'settings', label: 'Settings', to: '/app/settings' },
  ];
  if (role === 'admin') items.push({ key: 'admin', label: 'Admin', to: '/app/admin' });
  return items;
}

/**
 * The sidebar's "More" list under Collections: pages of their own only. Import & export,
 * sharing and privacy live in Settings (and the account menu); Settings and Admin are pinned
 * at the bottom.
 */
export const sidebarMore = () => moreMenu('user').filter((i) => i.key === 'offline' || i.key === 'trash');

/** Links pinned to the bottom of the sidebar: Settings for everyone, Admin only for admins. */
export function sidebarFooter(role: 'user' | 'admin' | undefined): Array<{ key: 'settings' | 'admin'; label: string; to: string }> {
  return [
    { key: 'settings' as const, label: 'Settings', to: '/app/settings' },
    ...(role === 'admin' ? [{ key: 'admin' as const, label: 'Admin', to: '/app/admin' }] : []),
  ];
}

/** Whether a sidebar footer link is the current page (Settings includes its #sections). */
export const isFooterActive = (to: string, pathname: string) => pathname === to || pathname.startsWith(`${to}/`);

/**
 * The old Search page (/app/search?q=…) now lands on the Library filtered by the same words.
 * Drops its `mode` param (meaning vs exact words), which the Library doesn't use.
 */
export function searchPageRedirect(search: string): string {
  const params = new URLSearchParams(search);
  params.delete('mode');
  const qs = params.toString();
  return qs ? `/app?${qs}` : '/app';
}

/** Pages that filter within themselves; from anywhere else the top-bar search filters the Library. */
const SCOPED_SEARCH = /^\/app(\/favourites|\/archive|\/collections\/[^/]+)?$/;

export function searchTarget(pathname: string, current: string, q: string): string {
  const scoped = SCOPED_SEARCH.test(pathname.replace(/\/$/, '') || '/');
  const base = scoped ? pathname : '/app';
  const next = new URLSearchParams(scoped ? current : undefined);
  if (q) next.set('q', q);
  else next.delete('q');
  const qs = next.toString();
  return qs ? `${base}?${qs}` : base;
}

export interface OnboardingState {
  active: boolean;
  saved: boolean;
  dismissed: boolean;
}

/** Whether the getting-started checklist should show, and how far along it is. */
export function checklistStatus(o: OnboardingState | undefined): { show: boolean; done: number; total: number } {
  const total = 1;
  if (!o) return { show: false, done: 0, total };
  const done = [o.saved].filter(Boolean).length;
  return { show: o.active && !o.dismissed && done < total, done, total };
}
