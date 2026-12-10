import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { meKey } from '@/features/auth/hooks';
import { invalidateLibrary } from '@/features/items/hooks';
import type { User } from '@/types/api';

const onboardingKey = ['onboarding'] as const;

/** How many sample items the user still has (for the "Remove samples" button). */
export function useSampleCount(enabled = true) {
  return useQuery({
    queryKey: onboardingKey,
    queryFn: () => api<{ samples: number }>('/users/me/onboarding').then((r) => r.samples),
    enabled,
    staleTime: 60_000,
  });
}

function useSampleMutation<T>(fn: () => Promise<T>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all([invalidateLibrary(qc), qc.invalidateQueries({ queryKey: onboardingKey })]),
  });
}

export const useAddSamples = () =>
  useSampleMutation(() => api<{ added: number; total: number }>('/users/me/samples', { method: 'POST' }));

export const useRemoveSamples = () =>
  useSampleMutation(() => api<{ removed: number }>('/users/me/samples', { method: 'DELETE' }));

/** Hides the getting-started checklist for good. */
export function useDismissOnboarding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/users/me/onboarding', { method: 'PATCH', body: { dismissed: true } }),
    onMutate: () => {
      const prev = qc.getQueryData<User | null>(meKey);
      if (prev) qc.setQueryData<User>(meKey, { ...prev, onboarding: { ...prev.onboarding, dismissed: true } });
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(meKey, ctx.prev);
    },
  });
}
