import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { invalidateLibrary } from '@/features/items/hooks';
import type { ItemType } from '@/features/items/types';

export interface TrashItem {
  itemId: string;
  title: string;
  type: ItemType;
  url: string | null;
  siteName: string | null;
  highlightCount: number;
  deletedAt: string;
  purgeAt: string;
  owned: boolean;
}

const trashKey = ['trash'] as const;

export const getTrash = () => api<{ items: TrashItem[]; retentionDays: number }>('/trash');
export const restoreItems = (itemIds: string[]) => api<{ restored: number }>('/trash/restore', { method: 'POST', body: { itemIds } });
export const purgeItems = (itemIds: string[]) => api<{ deleted: number }>('/trash/purge', { method: 'POST', body: { itemIds } });
export const emptyTrash = () => api<{ deleted: number }>('/trash', { method: 'DELETE' });

export function useTrash() {
  return useQuery({ queryKey: trashKey, queryFn: getTrash });
}

export function useRestoreItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: restoreItems,
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: trashKey }), invalidateLibrary(qc)]),
  });
}

export function usePurgeItems() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: purgeItems, onSettled: () => qc.invalidateQueries({ queryKey: trashKey }) });
}

export function useEmptyTrash() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: emptyTrash, onSettled: () => qc.invalidateQueries({ queryKey: trashKey }) });
}

/** "Moved to Trash · Undo": the toast every delete shows. Undo restores the same items. */
export function useMovedToTrashToast() {
  const restore = useRestoreItems();
  return (itemIds: string[]) =>
    toast.success(itemIds.length === 1 ? 'Moved to Trash' : `Moved ${itemIds.length} items to Trash`, {
      action: {
        label: 'Undo',
        onClick: () =>
          restore.mutate(itemIds, {
            onSuccess: () => toast.success(itemIds.length === 1 ? 'Restored' : `Restored ${itemIds.length} items`),
            onError: (e) => toast.error(e.message),
          }),
      },
    });
}
