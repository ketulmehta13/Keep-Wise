import { useMemo, useState } from 'react';
import { BellOff } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { useUpdateItem, toastUndone } from '@/features/items/hooks';
import type { Item } from '@/features/items/types';
import { formatReminder, reminderPresets, toLocalInput } from '@/lib/reminders';
import { askNotificationPermission } from './notify';

/** "Remind me": quick picks, a custom date and time, or clear the reminder. */
export function RemindDialog({ item, open, onClose }: { item: Item; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Remind me" description="We’ll bring this back to the top of your Library, and email you if email is set up.">
      <RemindForm item={item} onClose={onClose} />
    </Dialog>
  );
}

function RemindForm({ item, onClose }: { item: Item; onClose: () => void }) {
  const update = useUpdateItem();
  const now = useMemo(() => new Date(), []);
  const presets = useMemo(() => reminderPresets(now), [now]);
  const [custom, setCustom] = useState(() => toLocalInput(item.remindAt ? new Date(item.remindAt) : presets[0]!.at));

  const save = (at: Date | null) => {
    update.mutate(
      { id: item.id, patch: { remindAt: at ? at.toISOString() : null } },
      {
        onSuccess: () => toast.success(at ? `Reminder set for ${formatReminder(at, new Date())}` : 'Reminder removed'),
        onError: toastUndone,
      },
    );
    if (at) void askNotificationPermission();
    onClose();
  };

  const customDate = custom ? new Date(custom) : null;
  const customValid = !!customDate && !Number.isNaN(customDate.getTime()) && customDate.getTime() > now.getTime();

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        {presets.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => save(p.at)}
            className="flex flex-col items-start rounded-xl border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:bg-sunken focus-visible:outline-2 focus-visible:outline-accent"
          >
            <span className="text-sm font-medium text-ink">{p.label}</span>
            <span className="text-xs text-ink-muted">{formatReminder(p.at, now)}</span>
          </button>
        ))}
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (customValid) save(customDate);
        }}
      >
        <label htmlFor="remind-at" className="text-sm font-medium text-ink">
          Pick a date and time
        </label>
        <div className="flex gap-2">
          <input
            id="remind-at"
            type="datetime-local"
            value={custom}
            min={toLocalInput(now)}
            onChange={(e) => setCustom(e.target.value)}
            className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-ink pointer-coarse:h-11"
          />
          <Button type="submit" disabled={!customValid}>
            Set
          </Button>
        </div>
      </form>
      {item.remindAt && (
        <Button variant="ghost" className="self-start" onClick={() => save(null)}>
          <BellOff className="size-4" aria-hidden="true" /> Remove reminder
        </Button>
      )}
    </div>
  );
}
