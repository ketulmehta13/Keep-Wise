import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SavedTheme, ThemeMode } from '@/types/api';

const deviceTheme = (): ThemeMode =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

/** Maps any saved value (including legacy 'system') to an explicit light/dark mode. */
export const toThemeMode = (value: SavedTheme | undefined | null): ThemeMode =>
  value === 'light' || value === 'dark' ? value : deviceTheme();

interface ThemeState {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggle: () => void;
}

// Persist key must match the inline no-flash script in index.html.
export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      // First visit starts from the device preference; after that it's the user's explicit choice.
      mode: deviceTheme(),
      setMode: (mode) => set({ mode }),
      toggle: () => set({ mode: get().mode === 'dark' ? 'light' : 'dark' }),
    }),
    {
      name: 'kw-theme',
      version: 1,
      migrate: (persisted) => ({ mode: toThemeMode((persisted as { mode?: SavedTheme } | undefined)?.mode) }) as ThemeState,
    },
  ),
);

export function applyTheme(mode: ThemeMode): void {
  document.documentElement.classList.toggle('dark', mode === 'dark');
  document.documentElement.style.colorScheme = mode;
}

/** Keeps <html class="dark"> in sync with the store. Returns an unsubscribe fn. */
export function startThemeSync(): () => void {
  applyTheme(useThemeStore.getState().mode);
  return useThemeStore.subscribe((s) => applyTheme(s.mode));
}
