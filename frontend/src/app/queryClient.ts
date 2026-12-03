import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Try once even offline, so readers can fall back to their stored copy instead of waiting.
      networkMode: 'offlineFirst',
      // Don't retry client errors (4xx) or while offline; retry transient failures twice.
      retry: (count, err) => navigator.onLine && !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
    mutations: {
      // Run offline too: the reader queues highlights and progress when the request fails.
      networkMode: 'offlineFirst',
    },
  },
});
