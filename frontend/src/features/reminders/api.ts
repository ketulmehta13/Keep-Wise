import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { itemKeys } from '@/features/items/hooks';
import type { Item } from '@/features/items/types';

export const reminderKeys = { all: [...itemKeys.all, 'reminders'] as const };

/** Due and upcoming reminders. Lives under the items key, so any item change refreshes it. */
export function useReminders() {
  return useQuery({
    queryKey: reminderKeys.all,
    queryFn: () => api<{ due: Item[]; upcoming: Item[] }>('/items/reminders'),
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
    staleTime: 60_000,
  });
}
