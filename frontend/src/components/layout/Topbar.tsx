import { Menu } from 'lucide-react';
import { useUiStore } from '@/stores/ui.store';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';
import { LogoMark } from './Logo';

export function Topbar() {
  const setSidebarOpen = useUiStore((s) => s.setSidebarOpen);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-paper/85 px-4 backdrop-blur sm:px-6 lg:px-10">
      <button
        type="button"
        onClick={() => setSidebarOpen(true)}
        className="grid size-10 place-items-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>
      <LogoMark className="size-7 lg:hidden" />
      {/* Quick-add / search box mounts here (items feature). */}
      <div id="topbar-slot" className="min-w-0 flex-1" />
      <div className="flex items-center gap-1">
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}
