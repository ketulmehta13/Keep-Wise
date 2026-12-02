import { NavLink } from 'react-router';
import { Archive, Library, Settings, Star, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Logo } from './Logo';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const PRIMARY: NavItem[] = [
  { to: '/app', label: 'Library', icon: Library, end: true },
  { to: '/app/favourites', label: 'Favourites', icon: Star },
  { to: '/app/archive', label: 'Archive', icon: Archive },
];

const SECONDARY: NavItem[] = [{ to: '/app/settings', label: 'Settings', icon: Settings }];

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {items.map(({ to, label, icon: Icon, end }) => (
        <li key={to}>
          <NavLink
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isActive ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-sunken hover:text-ink',
              )
            }
          >
            <Icon className="size-[18px]" aria-hidden="true" />
            {label}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

/** Sidebar content, shared by the fixed desktop rail and the mobile drawer. */
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-6 px-3 py-5">
      <div className="px-3">
        <Logo />
      </div>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-6">
        <NavList items={PRIMARY} onNavigate={onNavigate} />
        <div>
          <h2 className="px-3 pb-2 font-sans text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Collections
          </h2>
          <p className="px-3 text-sm text-ink-muted">No collections yet.</p>
        </div>
      </nav>
      <nav aria-label="Account">
        <NavList items={SECONDARY} onNavigate={onNavigate} />
      </nav>
    </div>
  );
}
