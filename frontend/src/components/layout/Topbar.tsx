import { Link } from 'react-router';
import { Menu, PanelLeftOpen } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useSidebarPrefs, useUiStore } from '@/stores/ui.store';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';
import { AppIcon } from './Logo';
import { SearchBox } from './SearchBox';

export function Topbar() {
  const setSidebarOpen = useUiStore((s) => s.setSidebarOpen);
  const collapsed = useSidebarPrefs((s) => s.collapsed);
  const setCollapsed = useSidebarPrefs((s) => s.setCollapsed);

  return (
    // Top padding clears the iPhone notch / status bar when installed as a PWA.
    <header className="sticky top-0 z-30 border-b border-line bg-paper/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="flex h-16 items-center gap-2 px-[max(0.75rem,env(safe-area-inset-left))] sm:gap-3 sm:px-6 lg:px-8 2xl:px-12">
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="grid size-11 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
        {/* Computer, sidebar closed: bring it back. */}
        {collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="hidden size-10 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink lg:grid"
            aria-label="Open sidebar"
            title="Open sidebar"
          >
            <PanelLeftOpen className="size-5" aria-hidden="true" />
          </button>
        )}
        {/* Logo = home, as in most apps. */}
        <Link to="/app" aria-label="KeepWise library" className={cn('grid shrink-0 place-items-center rounded-lg pointer-coarse:size-11', !collapsed && 'lg:hidden')}>
          <AppIcon className="size-8" />
        </Link>
        <div className="min-w-0 flex-1">
          <SearchBox />
        </div>
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
