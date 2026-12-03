import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const OFFLINE_LIMITS = [25, 50, 100] as const;

/** Per-device choice (offline copies live on this device only). */
export const useOfflineSettings = create<{ enabled: boolean; limit: number; setEnabled: (v: boolean) => void; setLimit: (n: number) => void }>()(
  persist(
    (set) => ({
      enabled: true,
      limit: 50,
      setEnabled: (enabled) => set({ enabled }),
      setLimit: (limit) => set({ limit }),
    }),
    { name: 'kw-offline', partialize: ({ enabled, limit }) => ({ enabled, limit }) },
  ),
);

/** What's on this device right now (not persisted: rebuilt from IndexedDB on load). */
export const useOfflineState = create<{
  ids: Set<string>;
  pending: number;
  syncing: boolean;
  lastSyncAt: number | null;
  error: string | null;
}>(() => ({ ids: new Set(), pending: 0, syncing: false, lastSyncAt: null, error: null }));
