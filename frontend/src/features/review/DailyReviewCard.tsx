import { Link } from 'react-router';
import { Brain, Flame } from 'lucide-react';
import { buttonClasses } from '@/components/ui/Button';
import { useReviewToday } from './api';

/** Library nudge: shown only while some of today's highlights are still waiting. */
export function DailyReviewCard() {
  const { data } = useReviewToday();
  const waiting = data?.highlights.length ?? 0;
  if (!data || !waiting) return null;

  return (
    <section aria-labelledby="review-heading" className="mb-6 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:p-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
        <Brain className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="review-heading" className="font-sans text-sm font-semibold uppercase tracking-wide text-accent">
          Daily review · {waiting}
        </h2>
        <p className="truncate text-sm text-ink-muted">
          {waiting} {waiting === 1 ? 'highlight is' : 'highlights are'} ready to revisit
          {data.streak > 0 && (
            <>
              {' · '}
              <Flame className="inline size-3.5 align-[-2px] text-accent" aria-hidden="true" /> {data.streak}-day streak
            </>
          )}
        </p>
      </div>
      <Link to="/app/review" className={buttonClasses('primary', 'sm', 'self-start sm:self-auto')}>
        Start review
      </Link>
    </section>
  );
}
