import { NavLink } from 'react-router';
import { Library, MessageCircleQuestion, Settings, Star, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

const TABS: Array<{ to: string; label: string; icon: LucideIcon; end?: boolean }> = [
  { to: '/app', label: 'Library', icon: Library, end: true },
  { to: '/app/favourites', label: 'Favourites', icon: Star },
  { to: '/app/ask', label: 'Ask', icon: MessageCircleQuestion },
  { to: '/app/settings', label: 'Settings', icon: Settings },
];

/**
 * Bottom tab bar on phones and tablets (the sidebar takes over from `lg`), so the
 * library is always one thumb-tap away. Tapping the current tab scrolls to the top.
 */
export function MobileTabBar() {
  return (
    <nav
      aria-label="Quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-4">
        {TABS.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              onClick={(e) => {
                if (e.currentTarget.getAttribute('aria-current') === 'page') window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={({ isActive }) =>
                cn(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                  isActive ? 'text-accent' : 'text-ink-muted hover:text-ink',
                )
              }
            >
              <Icon className="size-5" aria-hidden="true" />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
