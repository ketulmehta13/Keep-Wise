import { NavLink } from 'react-router';
import { cn } from '@/lib/cn';
import { LIBRARY_TABS } from '@/lib/nav';

/** All · Favourites · Archive · Tags — the Library's views, each still at its old URL. */
export function LibraryTabs() {
  return (
    <nav aria-label="Library views" className="-mx-1 mb-6 overflow-x-auto px-1">
      <ul className="flex w-max gap-1 rounded-xl border border-line bg-surface p-1">
        {LIBRARY_TABS.map(({ label, to }) => (
          <li key={to}>
            <NavLink
              to={to}
              end
              className={({ isActive }) =>
                cn(
                  'flex h-9 items-center rounded-lg px-3.5 text-sm font-medium transition-colors pointer-coarse:h-10',
                  isActive ? 'bg-accent text-on-accent' : 'text-ink-muted hover:bg-sunken hover:text-ink',
                )
              }
            >
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
