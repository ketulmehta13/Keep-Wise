import { Link } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { Archive, Brain, Check, Flame, Highlighter, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { PageTransition } from '@/components/layout/PageTransition';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { Button, buttonClasses } from '@/components/ui/Button';
import { hostname } from '@/lib/format';
import { useHotkey } from '@/lib/useHotkey';
import { useAnswerReview, useReviewToday, type ReviewAction, type ReviewCard } from './api';

const SWATCH: Record<ReviewCard['color'], string> = {
  yellow: '#fde68a',
  green: '#bbf7d0',
  blue: '#bfdbfe',
  pink: '#fbcfe8',
  orange: '#fed7aa',
};

const DONE_MESSAGE: Record<ReviewAction, string> = {
  remember: 'Nice. It’ll come back in a while.',
  again: 'We’ll show it again tomorrow.',
  retire: 'Retired. You won’t see it again.',
};

/** Daily highlight review: five of your highlights a day, spaced out the more you remember them. */
export default function ReviewPage() {
  const { data, isPending, isError, error } = useReviewToday();
  const answer = useAnswerReview();
  const card = data?.highlights[0];

  const act = (action: ReviewAction) => {
    if (!card || answer.isPending) return;
    answer.mutate({ id: card.id, action }, { onSuccess: () => toast.success(DONE_MESSAGE[action], { duration: 1500 }), onError: (e) => toast.error(e.message) });
  };
  useHotkey('1', () => act('again'));
  useHotkey('2', () => act('remember'));

  return (
    <PageTransition>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold sm:text-4xl">Daily review</h1>
          <p className="mt-1 text-sm text-ink-muted">Five highlights a day. The ones you remember come back less often.</p>
        </div>
        {data && data.hasHighlights && (
          <div className="flex items-center gap-4 text-sm">
            <span className="flex items-center gap-1.5 font-medium" title={`Best streak: ${data.bestStreak} days`}>
              <Flame className="size-4 text-accent" aria-hidden="true" />
              {data.streak} day{data.streak === 1 ? '' : 's'} streak
            </span>
            <span className="text-ink-muted">
              {Math.min(data.reviewedToday, data.dailyGoal)} of {data.dailyGoal} today
            </span>
          </div>
        )}
      </header>

      {isPending ? (
        <Skeleton className="h-56 w-full max-w-2xl rounded-2xl" />
      ) : isError ? (
        <EmptyState icon={Brain} title="Can’t load your review" description={error.message} />
      ) : !data.hasHighlights ? (
        <EmptyState
          icon={Highlighter}
          title="Nothing to review yet"
          description="Open any saved article in the reader and highlight the lines worth keeping. They’ll start showing up here the next day."
          action={
            <Link to="/app" className={buttonClasses('primary')}>
              Go to your library
            </Link>
          }
        />
      ) : !card ? (
        <EmptyState
          icon={Check}
          title={data.reviewedToday >= data.dailyGoal ? 'Done for today' : 'Nothing due today'}
          description={
            data.reviewedToday >= data.dailyGoal
              ? `You reviewed ${data.reviewedToday} highlights. Come back tomorrow to keep your ${data.streak}-day streak going.`
              : 'Your highlights are scheduled for later. Highlight something new to add to tomorrow’s review.'
          }
        />
      ) : (
        <div className="max-w-2xl">
          <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(Math.min(data.reviewedToday, data.dailyGoal) / data.dailyGoal) * 100}%` }} />
          </div>
          <AnimatePresence mode="wait">
            <motion.article
              key={card.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.18 }}
              className="rounded-2xl border border-line bg-surface p-5 sm:p-7"
              aria-live="polite"
            >
              <blockquote className="border-l-4 pl-4 font-serif text-lg leading-relaxed sm:text-xl" style={{ borderColor: SWATCH[card.color] ?? SWATCH.yellow }}>
                {card.text}
              </blockquote>
              {card.note && <p className="mt-4 rounded-lg bg-sunken px-3 py-2 text-sm text-ink-muted">Your note: {card.note}</p>}
              <Link
                to={`/app/items/${card.item.id}/read?h=${card.id}`}
                className="mt-5 flex min-w-0 items-center gap-2 text-sm text-ink-muted hover:text-accent"
              >
                {card.item.favicon && <img src={card.item.favicon} alt="" className="size-4 shrink-0 rounded-sm" />}
                <span className="truncate">
                  {card.item.title}
                  {card.item.siteName || card.item.url ? ` · ${card.item.siteName ?? hostname(card.item.url)}` : ''}
                </span>
              </Link>

              <div className="mt-6 flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => act('again')} disabled={answer.isPending} title="Show it again tomorrow (1)">
                  <RotateCcw className="size-4" aria-hidden="true" /> Again
                </Button>
                <Button onClick={() => act('remember')} disabled={answer.isPending} title="I remember this (2)">
                  <Check className="size-4" aria-hidden="true" /> Remember
                </Button>
                <Button variant="ghost" className="ml-auto" onClick={() => act('retire')} disabled={answer.isPending} title="Never show this one again">
                  <Archive className="size-4" aria-hidden="true" /> Retire
                </Button>
              </div>
            </motion.article>
          </AnimatePresence>
          <p className="mt-3 text-xs text-ink-muted">Shortcuts: 1 = Again, 2 = Remember</p>
        </div>
      )}
    </PageTransition>
  );
}
