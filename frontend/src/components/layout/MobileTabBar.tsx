import { Link, useLocation } from 'react-router';
import { cn } from '@/lib/cn';
import { MAIN_NAV, isActiveSection } from '@/lib/nav';
import { useUiStore } from '@/stores/ui.store';
import { NAV_ICONS } from './navIcons';

// Phones put Save in the middle, where the thumb rests.
const ORDER = ['library', 'search', 'save', 'ask', 'collections'] as const;
const TABS = ORDER.map((key) => MAIN_NAV.find((n) => n.key === key)!);

/**
 * Bottom tab bar on phones and tablets (the sidebar takes over from `lg`) with the same five
 * sections as the sidebar. Tapping the current tab scrolls to the top.
 */
export function MobileTabBar() {
  const { pathname } = useLocation();
  const setSaveOpen = useUiStore((s) => s.setSaveOpen);

  return (
    <nav
      aria-label="Quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {TABS.map(({ key, label, to }) => {
          const Icon = NAV_ICONS[key];
          if (!to) {
            return (
              <li key={key} className="grid place-items-center">
                <button
                  type="button"
                  onClick={() => setSaveOpen(true)}
                  className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-accent"
                >
                  <span className="grid size-9 place-items-center rounded-full bg-accent text-on-accent shadow-sm">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  {label}
                </button>
              </li>
            );
          }
          const active = isActiveSection(key, pathname);
          return (
            <li key={key}>
              <Link
                to={to}
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (pathname === to) window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                  active ? 'text-accent' : 'text-ink-muted hover:text-ink',
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
