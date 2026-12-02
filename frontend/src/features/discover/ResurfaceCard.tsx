import { Link } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { BookOpenCheck, Clock, History, X } from 'lucide-react';
import { toast } from 'sonner';
import { hostname, timeAgo } from '@/lib/format';
import { TypeIcon } from '@/features/items/components/TypeIcon';
import { useRespondToResurface, useResurface, type ResurfaceAction } from './api';

/** "From your library": up to three forgotten, unread saves, with gentle spaced repetition. */
export function ResurfaceCard() {
  const { data: items = [] } = useResurface();
  const respond = useRespondToResurface();
  if (!items.length) return null;

  const act = (id: string, action: ResurfaceAction) =>
    respond.mutate(
      { id, action },
      {
        onSuccess: () => toast.success(action === 'later' ? 'We’ll bring it back later' : action === 'read' ? 'Marked as read' : 'Won’t show this again'),
        onError: (err) => toast.error(err.message),
      },
    );

  return (
    <section aria-labelledby="resurface-heading" className="mb-6 rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <h2 id="resurface-heading" className="mb-3 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-accent">
        <History className="size-4" aria-hidden="true" /> From your library
      </h2>
      <ul className="flex flex-col divide-y divide-line">
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <motion.li
              key={item.id}
              layout
              exit={{ opacity: 0, height: 0 }}
              className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:gap-4"
            >
              <Link to={`/app/items/${item.id}`} className="group flex min-w-0 flex-1 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sunken text-ink-muted">
                  <TypeIcon type={item.type} className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium group-hover:text-accent">{item.title || 'Untitled'}</span>
                  <span className="block truncate text-xs text-ink-muted">
                    Saved {timeAgo(item.createdAt)}
                    {item.url ? ` · ${hostname(item.url)}` : ''}
                  </span>
                </span>
              </Link>
              <div className="flex shrink-0 gap-1 self-end sm:self-auto">
                <IconAction label="Mark as read" onClick={() => act(item.id, 'read')}>
                  <BookOpenCheck className="size-4" aria-hidden="true" />
                </IconAction>
                <IconAction label="Remind me later" onClick={() => act(item.id, 'later')}>
                  <Clock className="size-4" aria-hidden="true" />
                </IconAction>
                <IconAction label="Don’t show again" onClick={() => act(item.id, 'dismiss')}>
                  <X className="size-4" aria-hidden="true" />
                </IconAction>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="grid size-10 place-items-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink"
    >
      {children}
    </button>
  );
}
