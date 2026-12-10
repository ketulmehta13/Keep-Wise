import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useUiStore } from '@/stores/ui.store';
import { SidebarContent } from './Sidebar';
import { Topbar } from './Topbar';
import { MobileTabBar } from './MobileTabBar';
import { useRealtime } from '@/lib/realtime';
import { useOfflineSync } from '@/lib/offline/sync';
import { OfflineBanner } from './OfflineBanner';
import { useHotkey } from '@/lib/useHotkey';
import { SaveDialog } from '@/features/items/components/SaveDialog';

const modalOpen = () => Boolean(document.querySelector('dialog[open]'));

/** Slide-in navigation for phones and tablets (below the lg breakpoint). */
function MobileDrawer() {
  const open = useUiStore((s) => s.sidebarOpen);
  const setOpen = useUiStore((s) => s.setSidebarOpen);
  const panelRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  // Close on navigation.
  useEffect(() => setOpen(false), [pathname, setOpen]);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>('a, button')?.focus();
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (modalOpen()) return; // a dialog opened from the drawer handles its own keys
      if (e.key === 'Escape') setOpen(false);
      // Simple focus trap.
      if (e.key === 'Tab' && panelRef.current) {
        const nodes = panelRef.current.querySelectorAll<HTMLElement>('a, button');
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previouslyFocused?.focus();
    };
  }, [open, setOpen]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <motion.div
            className="absolute inset-0 bg-ink/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            className="absolute inset-y-0 left-0 w-80 max-w-[85vw] border-r border-line bg-paper pl-[env(safe-area-inset-left)] shadow-xl"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'tween', duration: 0.2 }}
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute right-2 top-[max(0.75rem,env(safe-area-inset-top))] z-10 grid size-11 place-items-center rounded-lg text-ink-muted hover:bg-sunken"
              aria-label="Close navigation"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
            <SidebarContent onNavigate={() => setOpen(false)} />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/**
 * Layout: drawer navigation on phones/tablets, fixed sidebar from laptop width (lg) up.
 * Content widens on large monitors (up to 96rem) and respects iOS safe areas.
 */
export function AppShell() {
  // AppShell only renders for signed-in users (inside RequireAuth).
  useRealtime(true);
  useOfflineSync();
  const setSaveOpen = useUiStore((s) => s.setSaveOpen);
  useHotkey('n', () => setSaveOpen(true));
  return (
    <div className="min-h-dvh bg-paper">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-line bg-paper lg:block">
        <SidebarContent />
      </aside>
      <MobileDrawer />
      <div className="lg:pl-64">
        <Topbar />
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[96rem] px-[max(1rem,env(safe-area-inset-left))] pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-6 lg:pb-8 focus:outline-none sm:px-6 lg:px-8 lg:pt-8 2xl:px-12"
        >
          <OfflineBanner />
          <Outlet />
        </main>
      </div>
      <MobileTabBar />
      <SaveDialog />
    </div>
  );
}
