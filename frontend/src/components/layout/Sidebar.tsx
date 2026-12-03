import { NavLink } from 'react-router';
import { Archive, BarChart3, Brain, HardDriveDownload, Hash, Library, MessageCircleQuestion, Settings, Shield, Star, Workflow, type LucideIcon } from 'lucide-react';
import { useMe } from '@/features/auth/hooks';
import { useAiStatus } from '@/features/search/hooks';
import { cn } from '@/lib/cn';
import { useItemCounts } from '@/features/items/hooks';
import type { ItemCounts } from '@/features/items/types';
import { SidebarCollections } from '@/features/collections/SidebarCollections';
import { Logo } from './Logo';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  count?: keyof ItemCounts;
}

const PRIMARY: NavItem[] = [
  { to: '/app', label: 'Library', icon: Library, end: true, count: 'all' },
  { to: '/app/ask', label: 'Ask', icon: MessageCircleQuestion },
  { to: '/app/review', label: 'Review', icon: Brain },
  { to: '/app/offline', label: 'Offline', icon: HardDriveDownload },
  { to: '/app/favourites', label: 'Favourites', icon: Star, count: 'favourites' },
  { to: '/app/archive', label: 'Archive', icon: Archive, count: 'archived' },
  { to: '/app/tags', label: 'Tags', icon: Hash },
  { to: '/app/rules', label: 'Rules', icon: Workflow },
  { to: '/app/insights', label: 'Insights', icon: BarChart3 },
];

const SECONDARY: NavItem[] = [{ to: '/app/settings', label: 'Settings', icon: Settings }];

function NavList({ items, onNavigate, counts }: { items: NavItem[]; onNavigate?: () => void; counts?: ItemCounts }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {items.map(({ to, label, icon: Icon, end, count }) => (
        <li key={to}>
          <NavLink
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors pointer-coarse:min-h-11',
                isActive ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-sunken hover:text-ink',
              )
            }
          >
            <Icon className="size-[18px] shrink-0" aria-hidden="true" />
            <span className="flex-1">{label}</span>
            {count && counts && counts[count] > 0 && (
              <span className="text-xs font-normal tabular-nums text-ink-faint">{counts[count]}</span>
            )}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

/** Sidebar content, shared by the fixed desktop rail and the mobile/tablet drawer. */
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { data: counts } = useItemCounts();
  const { data: me } = useMe();
  const { data: ai } = useAiStatus();
  // Ask needs Claude on the server; hide it until it's configured.
  const primary = ai?.llm.enabled ? PRIMARY : PRIMARY.filter((i) => i.to !== '/app/ask');
  const secondary = me?.role === 'admin' ? [{ to: '/app/admin', label: 'Admin', icon: Shield }, ...SECONDARY] : SECONDARY;

  return (
    <div className="flex h-full flex-col gap-4 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div className="px-3 pb-2">
        <Logo />
      </div>
      <nav aria-label="Main" className="-mx-3 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-3">
        <NavList items={primary} onNavigate={onNavigate} counts={counts} />
        <SidebarCollections onNavigate={onNavigate} />
      </nav>
      <nav aria-label="Account" className="border-t border-line pt-3">
        <NavList items={secondary} onNavigate={onNavigate} />
      </nav>
    </div>
  );
}
