import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as tagsApi from './api';

export const tagKeys = { all: ['tags'] as const };

export function useTags() {
  return useQuery({ queryKey: tagKeys.all, queryFn: tagsApi.listTags, staleTime: 30_000 });
}

function useInvalidateTagged() {
  const qc = useQueryClient();
  return () =>
    Promise.all([qc.invalidateQueries({ queryKey: tagKeys.all }), qc.invalidateQueries({ queryKey: ['items'] })]);
}

export function useRenameTag() {
  const invalidate = useInvalidateTagged();
  return useMutation({
    mutationFn: ({ from, to }: { from: string; to: string }) => tagsApi.updateTag(from, { name: to }),
    onSuccess: invalidate,
  });
}

export function useDeleteTag() {
  const invalidate = useInvalidateTagged();
  return useMutation({ mutationFn: tagsApi.deleteTag, onSuccess: invalidate });
}
