import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SavedTheme, ThemeMode } from '@/types/api';

/** Maps any saved value (including legacy 'system') to an explicit mode. Light unless dark was chosen. */
export const toThemeMode = (value: SavedTheme | undefined | null): ThemeMode => (value === 'dark' ? 'dark' : 'light');

interface ThemeState {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggle: () => void;
}

// Persist key must match the inline no-flash script in index.html.
export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      // Everyone starts in light; dark only after the user picks it with the toggle.
      mode: 'light',
      setMode: (mode) => set({ mode }),
      toggle: () => set({ mode: get().mode === 'dark' ? 'light' : 'dark' }),
    }),
    {
      name: 'kw-theme',
      // v1 copied the device's dark mode automatically; v2 resets that so the site opens in light.
      version: 2,
      migrate: () => ({ mode: 'light' }) as ThemeState,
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
