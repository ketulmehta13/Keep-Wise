import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { create } from 'zustand';
import { requestOfflineSync } from './offline/sync';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

/** Whether live updates are connected; when false, lists fall back to polling. */
export const useRealtimeStore = create<{ connected: boolean }>(() => ({ connected: false }));

/**
 * Subscribes to server "something changed" events and refetches the affected data
 * through the normal API. Events are coalesced so a burst triggers one refresh.
 */
export function useRealtime(enabled: boolean) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    // Auth rides on the httpOnly session cookie; after a token refresh the next reconnect succeeds.
    // Long-polling first, then upgrade: works behind proxies without WebSocket support (e.g. Vercel rewrites).
    const socket = io(API_BASE || undefined, { withCredentials: true, transports: ['polling', 'websocket'] });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ['items'] });
        void qc.invalidateQueries({ queryKey: ['tags'] });
        void qc.invalidateQueries({ queryKey: ['collections'] });
        requestOfflineSync(); // e.g. a new save finished processing: download it for offline reading
      }, 250);
    };

    socket.on('connect', () => useRealtimeStore.setState({ connected: true }));
    socket.on('disconnect', () => useRealtimeStore.setState({ connected: false }));
    socket.on('item:changed', refresh);
    socket.on('library:changed', refresh);
    socket.on('collection:changed', () => {
      refresh();
      void qc.invalidateQueries({ queryKey: ['sharing'] });
    });

    return () => {
      clearTimeout(timer);
      socket.disconnect();
      useRealtimeStore.setState({ connected: false });
    };
  }, [enabled, qc]);
}
