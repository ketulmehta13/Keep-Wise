import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Check, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { TypeIcon } from '@/features/items/components/TypeIcon';
import { toastUndone, useUpdateItem } from '@/features/items/hooks';
import { formatReminder, reminderPresets } from '@/lib/reminders';
import { useReminders } from './api';
import { notifyDue } from './notify';

/** Reminders that have come due, at the top of the Library: open, done, or snooze to tomorrow. */
export function RemindersCard() {
  const { data } = useReminders();
  const update = useUpdateItem();
  const navigate = useNavigate();
  const due = data?.due ?? [];

  useEffect(() => {
    if (due.length) notifyDue(due, (id) => navigate(`/app/items/${id}`));
  }, [due, navigate]);

  if (!due.length) return null;

  const set = (id: string, at: Date | null, message: string) =>
    update.mutate({ id, patch: { remindAt: at ? at.toISOString() : null } }, { onSuccess: () => toast.success(message), onError: toastUndone });

  return (
    <section aria-labelledby="reminders-heading" className="mb-6 rounded-2xl border border-accent/30 bg-accent/5 p-4 sm:p-5">
      <h2 id="reminders-heading" className="mb-3 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-accent">
        <Bell className="size-4" aria-hidden="true" /> Reminders
      </h2>
      <ul className="flex flex-col divide-y divide-line">
        <AnimatePresence initial={false}>
          {due.map((item) => (
            <motion.li
              key={item.id}
              layout
              exit={{ opacity: 0, height: 0 }}
              className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:gap-4"
            >
              <Link to={`/app/items/${item.id}`} className="group flex min-w-0 flex-1 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface text-ink-muted">
                  <TypeIcon type={item.type} className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium group-hover:text-accent">{item.title || 'Untitled'}</span>
                  <span className="block truncate text-xs text-ink-muted">
                    {item.remindAt ? `Due ${formatReminder(new Date(item.remindAt), new Date())}` : ''}
                  </span>
                </span>
              </Link>
              <div className="flex shrink-0 gap-1 self-end sm:self-auto">
                <IconAction label="Snooze until tomorrow" onClick={() => set(item.id, tomorrow(), 'Snoozed until tomorrow')}>
                  <Clock className="size-4" aria-hidden="true" />
                </IconAction>
                <IconAction label="Done" onClick={() => set(item.id, null, 'Reminder done')}>
                  <Check className="size-4" aria-hidden="true" />
                </IconAction>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

const tomorrow = () => reminderPresets(new Date()).find((p) => p.key === 'tomorrow')!.at;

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
