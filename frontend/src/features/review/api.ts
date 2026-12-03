import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type ReviewAction = 'remember' | 'again' | 'retire';

export interface ReviewCard {
  id: string;
  text: string;
  note: string;
  color: 'yellow' | 'green' | 'blue' | 'pink' | 'orange';
  timesReviewed: number;
  item: { id: string; title: string; url: string | null; siteName: string | null; favicon: string | null; type: string };
}

export interface ReviewToday {
  highlights: ReviewCard[];
  reviewedToday: number;
  dailyGoal: number;
  streak: number;
  bestStreak: number;
  hasHighlights: boolean;
}

export const reviewKeys = { today: ['review', 'today'] as const };

export function useReviewToday() {
  return useQuery({ queryKey: reviewKeys.today, queryFn: () => api<ReviewToday>('/review/today'), staleTime: 5 * 60_000 });
}

export function useAnswerReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: ReviewAction }) =>
      api<{ nextDueAt: string | null; retired: boolean; streak: number }>(`/review/${id}`, { method: 'POST', body: { action } }),
    // Move to the next card at once; the server confirms the streak.
    onMutate: ({ id }) =>
      qc.setQueryData<ReviewToday>(reviewKeys.today, (d) =>
        d ? { ...d, highlights: d.highlights.filter((h) => h.id !== id), reviewedToday: d.reviewedToday + 1 } : d,
      ),
    onSuccess: ({ streak }) =>
      qc.setQueryData<ReviewToday>(reviewKeys.today, (d) => (d ? { ...d, streak, bestStreak: Math.max(d.bestStreak, streak) } : d)),
    onError: () => qc.invalidateQueries({ queryKey: reviewKeys.today }),
  });
}
