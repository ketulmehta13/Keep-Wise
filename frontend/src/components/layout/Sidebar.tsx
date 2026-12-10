import { Link, useLocation } from 'react-router';
import { cn } from '@/lib/cn';
import { Fragment } from 'react';
import { LIBRARY_VIEWS, MAIN_NAV, isActiveSection, isFooterActive, isSidebarLibraryActive, sidebarFooter, sidebarMore } from '@/lib/nav';
import { useMe } from '@/features/auth/hooks';
import { LIBRARY_VIEW_ICONS, MORE_ICONS, NAV_ICONS } from './navIcons';
import { useUiStore } from '@/stores/ui.store';
import { useItemCounts } from '@/features/items/hooks';
import { SidebarCollections } from '@/features/collections/SidebarCollections';
import { Logo } from './Logo';

/** Sidebar content, shared by the fixed desktop rail and the mobile/tablet drawer. */
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { data: counts } = useItemCounts();
  const { pathname } = useLocation();
  const setSaveOpen = useUiStore((s) => s.setSaveOpen);
  const { data: user } = useMe();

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
              <li>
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
                  {key === 'library' && counts && counts.all > 0 && (
                    <span className="text-xs font-normal tabular-nums text-ink-faint">{counts.all}</span>
                  )}
                </Link>
              </li>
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
        <SidebarCollections onNavigate={onNavigate} />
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
