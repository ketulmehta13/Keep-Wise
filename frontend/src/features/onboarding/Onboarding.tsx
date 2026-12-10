import { useEffect } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Check, FlaskConical, MessageCircleQuestion, Plus, Search, Share2, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonClasses } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { checklistStatus } from '@/lib/nav';
import { useUiStore } from '@/stores/ui.store';
import { meKey, useMe } from '@/features/auth/hooks';
import { useItemCounts } from '@/features/items/hooks';
import { useAddSamples, useDismissOnboarding, useRemoveSamples, useSampleCount } from './hooks';

/** A query that finds the "spaced repetition" sample by meaning, not by its words. */
const MEANING_EXAMPLE = 'how do I remember what I read';

/** Shown instead of the empty library on first run: one clear action, plus samples to explore. */
export function WelcomePanel() {
  const setSaveOpen = useUiStore((s) => s.setSaveOpen);
  const add = useAddSamples();

  return (
    <section
      aria-labelledby="welcome-heading"
      className="rounded-2xl border border-line bg-surface px-6 py-10 text-center shadow-sm sm:px-10 sm:py-14"
    >
      <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
        <Sparkles className="size-7" aria-hidden="true" />
      </div>
      <h2 id="welcome-heading" className="text-2xl font-semibold sm:text-3xl">
        Welcome to KeepWise
      </h2>
      <p className="mx-auto mt-2 max-w-md text-ink-muted">
        Save anything worth keeping. KeepWise reads it, tags it and helps you find it again — even when you only remember what it was about.
      </p>
      <Button size="lg" className="mt-8" onClick={() => setSaveOpen(true)}>
        <Plus className="size-5" aria-hidden="true" /> Save your first link
      </Button>
      <p className="mx-auto mt-4 flex max-w-sm items-start justify-center gap-2 text-left text-sm text-ink-muted">
        <Share2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          On Android?{' '}
          <Link to="/app/settings#app" className="font-medium text-accent underline-offset-4 hover:underline">
            Install the app
          </Link>{' '}
          and KeepWise appears in your phone’s Share menu.
        </span>
      </p>
      <div className="mx-auto mt-8 max-w-sm border-t border-line pt-6">
        <p className="text-sm text-ink-muted">Just looking around?</p>
        <Button
          variant="secondary"
          className="mt-3"
          loading={add.isPending}
          onClick={() =>
            add.mutate(undefined, {
              onSuccess: () => toast.success('Added 3 sample items — try searching or asking about them'),
              onError: (err) => toast.error(err.message),
            })
          }
        >
          <FlaskConical className="size-4" aria-hidden="true" /> Add 3 sample items
        </Button>
      </div>
    </section>
  );
}

/** "You're looking at samples" note with one-click removal; shown while any sample remains. */
export function SamplesBanner() {
  const { data: samples } = useSampleCount();
  const remove = useRemoveSamples();
  if (!samples) return null;

  return (
    <div role="status" className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-line bg-sunken/60 px-4 py-3 text-sm">
      <FlaskConical className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-ink-muted">
        {samples === 1 ? '1 sample item is' : `${samples} sample items are`} in your library.
      </p>
      <Button
        variant="secondary"
        size="sm"
        className="h-9"
        loading={remove.isPending}
        onClick={() =>
          remove.mutate(undefined, {
            onSuccess: () => toast.success('Samples removed'),
            onError: (err) => toast.error(err.message),
          })
        }
      >
        Remove samples
      </Button>
    </div>
  );
}

/** Three-step checklist for new accounts; hides itself when done or dismissed. Steps are ticked by the server. */
export function GettingStarted() {
  const { data: me } = useMe();
  const { data: counts } = useItemCounts();
  const qc = useQueryClient();
  const setSaveOpen = useUiStore((s) => s.setSaveOpen);
  const dismiss = useDismissOnboarding();
  const status = checklistStatus(me?.onboarding);

  // Steps are recorded on the server; refresh when we come back to the library or the item count changes.
  const total = counts?.all;
  useEffect(() => {
    if (status.show) void qc.invalidateQueries({ queryKey: meKey });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-check when the library changes
  }, [total]);

  if (!me || !status.show) return null;
  const o = me.onboarding;

  const steps = [
    {
      done: o.saved,
      title: 'Save a link',
      hint: 'Paste any article, video or note.',
      action: (
        <button type="button" onClick={() => setSaveOpen(true)} className={buttonClasses('secondary', 'sm', 'h-9')}>
          <Plus className="size-4" aria-hidden="true" /> Save
        </button>
      ),
    },
    {
      done: o.searched,
      title: 'Search by meaning',
      hint: `Try “${MEANING_EXAMPLE}” — no exact words needed.`,
      action: (
        <Link to={`/app/search?q=${encodeURIComponent(MEANING_EXAMPLE)}`} className={buttonClasses('secondary', 'sm', 'h-9')}>
          <Search className="size-4" aria-hidden="true" /> Try it
        </Link>
      ),
    },
    {
      done: o.asked,
      title: 'Ask your library',
      hint: 'Get an answer from your saves, with sources.',
      action: (
        <Link to="/app/ask" className={buttonClasses('secondary', 'sm', 'h-9')}>
          <MessageCircleQuestion className="size-4" aria-hidden="true" /> Ask
        </Link>
      ),
    },
  ];

  return (
    <section aria-labelledby="getting-started" className="mb-6 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 id="getting-started" className="font-sans text-base font-semibold">
            Getting started
          </h2>
          <p className="text-sm text-ink-muted">
            {status.done} of {status.total} done
          </p>
        </div>
        <button
          type="button"
          onClick={() => dismiss.mutate()}
          className="-mr-2 -mt-1 grid size-10 place-items-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink pointer-coarse:size-11"
          aria-label="Hide getting started"
          title="Hide getting started"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div
        className="mb-4 h-1.5 overflow-hidden rounded-full bg-sunken"
        role="progressbar"
        aria-label="Getting started progress"
        aria-valuemin={0}
        aria-valuemax={status.total}
        aria-valuenow={status.done}
      >
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${(status.done / status.total) * 100}%` }} />
      </div>
      <ol className="flex flex-col gap-2">
        {steps.map((step, i) => (
          <li key={step.title} className="flex flex-wrap items-center gap-3 rounded-xl px-1 py-1.5 sm:flex-nowrap">
            <span
              className={cn(
                'grid size-7 shrink-0 place-items-center rounded-full border text-xs font-semibold',
                // Tinted fill + coloured tick stays readable in light and dark themes.
                step.done ? 'border-success bg-success/15 text-success' : 'border-line text-ink-muted',
              )}
              aria-hidden="true"
            >
              {step.done ? <Check className="size-4" /> : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn('text-sm font-medium', step.done && 'text-ink-muted line-through')}>
                {step.title}
                <span className="sr-only">{step.done ? ' (done)' : ' (to do)'}</span>
              </p>
              {!step.done && <p className="text-xs text-ink-muted">{step.hint}</p>}
            </div>
            {!step.done && <div className="ml-10 sm:ml-0">{step.action}</div>}
          </li>
        ))}
      </ol>
    </section>
  );
}
