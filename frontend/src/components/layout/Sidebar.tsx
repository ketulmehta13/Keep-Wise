import { Link, useLocation } from 'react-router';
import { cn } from '@/lib/cn';
import { Fragment, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';
import { LIBRARY_VIEWS, MAIN_NAV, isActiveSection, isFooterActive, isSidebarLibraryActive, sidebarFooter, sidebarMore } from '@/lib/nav';
import { useMe } from '@/features/auth/hooks';
import { LIBRARY_VIEW_ICONS, MORE_ICONS, NAV_ICONS } from './navIcons';
import { useSidebarPrefs, useUiStore } from '@/stores/ui.store';
import { useItemCounts } from '@/features/items/hooks';
import { SidebarCollections } from '@/features/collections/SidebarCollections';
import { Logo } from './Logo';

/** Sidebar content, shared by the fixed desktop rail and the mobile/tablet drawer. */
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { data: counts } = useItemCounts();
  const { pathname } = useLocation();
  const setSaveOpen = useUiStore((s) => s.setSaveOpen);
  const { data: user } = useMe();
  const collectionsOpen = useSidebarPrefs((s) => s.collectionsOpen);
  const setCollectionsOpen = useSidebarPrefs((s) => s.setCollectionsOpen);
  // Inside a collection, show where you are.
  const inCollection = /^\/app\/collections\/[^/]+/.test(pathname);
  useEffect(() => {
    if (inCollection) setCollectionsOpen(true);
  }, [inCollection, setCollectionsOpen]);

  return (
    <div className="flex h-full flex-col gap-4 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div className="px-3 pb-2">
        <Logo />
      </div>
      <nav aria-label="Main" className="-mx-3 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-3">
        <ul className="flex flex-col gap-0.5">
          {MAIN_NAV.map(({ key, label, to }) => {
            const Icon = NAV_ICONS[key];
            if (!to) {
              return (
                <li key={key} className="mb-2">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate?.();
                      setSaveOpen(true);
                    }}
                    aria-keyshortcuts="n"
                    className="flex min-h-10 w-full items-center gap-3 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-on-accent shadow-sm transition-colors hover:bg-accent-hover pointer-coarse:min-h-11"
                  >
                    <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                    <span className="flex-1 text-left">{label}</span>
                    <kbd className="hidden rounded border border-on-accent/30 px-1.5 font-sans text-xs opacity-80 lg:inline">n</kbd>
                  </button>
                </li>
              );
            }
            const active = key === 'library' ? isSidebarLibraryActive(pathname) : isActiveSection(key, pathname);
            return (
              <Fragment key={key}>
              <li className={key === 'collections' ? 'relative' : undefined}>
                <Link
                  to={to}
                  onClick={() => {
                    if (key === 'collections') setCollectionsOpen(true);
                    onNavigate?.();
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors pointer-coarse:min-h-11',
                    active ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-sunken hover:text-ink',
                  )}
                >
                  <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                  <span className="flex-1">{label}</span>
                  {key === 'library' && counts && counts.all > 0 && (
                    <span className="text-xs font-normal tabular-nums text-ink-faint">{counts.all}</span>
                  )}
                  {/* Room for the dropdown arrow, which sits on top of the link. */}
                  {key === 'collections' && <span className="w-8" aria-hidden="true" />}
                </Link>
                {key === 'collections' && (
                  <button
                    type="button"
                    onClick={() => setCollectionsOpen(!collectionsOpen)}
                    aria-expanded={collectionsOpen}
                    aria-controls="sidebar-collections"
                    aria-label={collectionsOpen ? 'Hide your collections' : 'Show your collections'}
                    title={collectionsOpen ? 'Hide your collections' : 'Show your collections'}
                    className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-ink-muted hover:bg-sunken hover:text-ink pointer-coarse:size-10"
                  >
                    <ChevronDown className={cn('size-4 transition-transform', collectionsOpen && 'rotate-180')} aria-hidden="true" />
                  </button>
                )}
              </li>
              {key === 'collections' && collectionsOpen && (
                <li id="sidebar-collections">
                  <SidebarCollections onNavigate={onNavigate} />
                </li>
              )}
              {/* Favourites, Archive and Tags: the Library's other pages, right under it. */}
              {key === 'library' &&
                LIBRARY_VIEWS.map((v) => {
                  const ViewIcon = LIBRARY_VIEW_ICONS[v.key];
                  const viewActive = isFooterActive(v.to, pathname);
                  const count = v.key === 'favourites' ? counts?.favourites : v.key === 'archive' ? counts?.archived : undefined;
                  return (
                    <li key={v.key}>
                      <Link
                        to={v.to}
                        onClick={onNavigate}
                        aria-current={viewActive ? 'page' : undefined}
                        className={cn(
                          'flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors pointer-coarse:min-h-11',
                          viewActive ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-sunken hover:text-ink',
                        )}
                      >
                        <ViewIcon className="size-[18px] shrink-0" aria-hidden="true" />
                        <span className="flex-1">{v.label}</span>
                        {!!count && <span className="text-xs font-normal tabular-nums text-ink-faint">{count}</span>}
                      </Link>
                    </li>
                  );
                })}
              </Fragment>
            );
          })}
        </ul>
        <div>
          <h2 className="px-3 pb-1 font-sans text-xs font-semibold uppercase tracking-wider text-ink-muted">More</h2>
          <ul className="flex flex-col gap-0.5">
            {sidebarMore().map(({ key, label, to }) => {
              const Icon = MORE_ICONS[key];
              // Settings sections (#import, #privacy…) aren't pages of their own: never "current".
              const active = !to.includes('#') && isFooterActive(to, pathname);
              return (
                <li key={key}>
                  <Link
                    to={to}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex min-h-10 items-center gap-3 rounded-lg px-3 py-1.5 text-sm transition-colors pointer-coarse:min-h-11',
                      active ? 'bg-accent-soft font-medium text-accent' : 'text-ink-muted hover:bg-sunken hover:text-ink',
                    )}
                  >
                    <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
      {/* Pinned to the bottom: Settings for everyone, Admin only for admins. */}
      <nav aria-label="Account" className="border-t border-line pt-3">
        <ul className="flex flex-col gap-0.5">
          {sidebarFooter(user?.role).map(({ key, label, to }) => {
            const Icon = MORE_ICONS[key];
            const active = isFooterActive(to, pathname);
            return (
              <li key={key}>
                <Link
                  to={to}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors pointer-coarse:min-h-11',
                    active ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-sunken hover:text-ink',
                  )}
                >
                  <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                  <span className="flex-1">{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
