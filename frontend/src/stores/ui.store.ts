import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type LibraryLayout = 'grid' | 'list';

interface UiState {
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  /** The Save dialog, opened from the main navigation or the "n" shortcut. */
  saveOpen: boolean;
  setSaveOpen: (open: boolean) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  sidebarOpen: false,
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  saveOpen: false,
  setSaveOpen: (saveOpen) => set({ saveOpen }),
}));

interface LayoutState {
  layout: LibraryLayout;
  setLayout: (layout: LibraryLayout) => void;
}

/** Grid or list view for item cards; remembered on this device. */
export const useLayoutStore = create<LayoutState>()(
  persist((set) => ({ layout: 'grid', setLayout: (layout) => set({ layout }) }), { name: 'kw-layout' }),
);

interface SidebarPrefs {
  /** The Collections dropdown in the sidebar. Closed by default to save space. */
  collectionsOpen: boolean;
  setCollectionsOpen: (open: boolean) => void;
  /** Desktop: the sidebar is hidden (closed from beside the logo, reopened from the top bar). */
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
}

/** Sidebar choices remembered on this device. */
export const useSidebarPrefs = create<SidebarPrefs>()(
  persist(
    (set) => ({
      collectionsOpen: false,
      setCollectionsOpen: (collectionsOpen) => set({ collectionsOpen }),
      collapsed: false,
      setCollapsed: (collapsed) => set({ collapsed }),
    }),
    { name: 'kw-sidebar' },
  ),
);
