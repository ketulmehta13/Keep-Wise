import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ThemeMode } from '@/types/api';

interface ThemeState {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

// Persist key must match the inline no-flash script in index.html.
export const useThemeStore = create<ThemeState>()(
  persist((set) => ({ mode: 'system', setMode: (mode) => set({ mode }) }), { name: 'kw-theme' }),
);

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') return darkQuery().matches ? 'dark' : 'light';
  return mode;
}

export function applyTheme(mode: ThemeMode): void {
  const resolved = resolveTheme(mode);
  document.documentElement.classList.toggle('dark', resolved === 'dark');
  document.documentElement.style.colorScheme = resolved;
}

/** Keeps <html class="dark"> in sync with the store and OS preference. Returns an unsubscribe fn. */
export function startThemeSync(): () => void {
  applyTheme(useThemeStore.getState().mode);
  const unsub = useThemeStore.subscribe((s) => applyTheme(s.mode));
  const mq = darkQuery();
  const onChange = () => {
    if (useThemeStore.getState().mode === 'system') applyTheme('system');
  };
  mq.addEventListener('change', onChange);
  return () => {
    unsub();
    mq.removeEventListener('change', onChange);
  };
}
