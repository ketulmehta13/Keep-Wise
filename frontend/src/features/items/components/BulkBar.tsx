import { useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Archive, ArchiveRestore, BookOpenCheck, FolderInput, Star, Tag, Trash2, X, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { Dialog } from '@/components/ui/Dialog';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { CollectionSelect } from '@/features/collections/CollectionSelect';
import { TagInput } from '@/features/tags/TagInput';
import { useBulkItems } from '../hooks';
import type { BulkRequest } from '../types';

function BarButton({ icon: Icon, label, onClick, danger }: { icon: LucideIcon; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        'flex h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-medium transition-colors',
        danger ? 'text-danger hover:bg-danger/10' : 'text-ink hover:bg-sunken',
      )}
    >
      <Icon className="size-[18px]" aria-hidden="true" />
      <span className="hidden md:inline">{label}</span>
    </button>
  );
}

function DialogActions({ children }: { children: ReactNode }) {
  return <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>;
}

interface BulkBarProps {
  ids: string[];
  archived: boolean;
  onDone: () => void;
}

/** Floating action bar for multi-select. Sits above the iOS home indicator. */
export function BulkBar({ ids, archived, onDone }: BulkBarProps) {
  const bulk = useBulkItems();
  const [dialog, setDialog] = useState<null | 'move' | 'tag' | 'delete'>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>([]);

  const run = (body: BulkRequest, verb: string) =>
    bulk.mutate(body, {
      onSuccess: (r) => {
        toast.success(`${verb} ${r.modified} item${r.modified === 1 ? '' : 's'}`);
        setDialog(null);
        onDone();
      },
      onError: (err) => toast.error(err.message),
    });

  return (
    <motion.div
      role="region"
      aria-label="Bulk actions"
      initial={{ y: 96, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 96, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 36 }}
      className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:pl-[calc(16rem+0.75rem)]"
    >
      <div className="mx-auto flex max-w-3xl items-center gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-xl">
        <span className="shrink-0 px-2 text-sm font-semibold tabular-nums">{ids.length} selected</span>
        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <BarButton icon={FolderInput} label="Move" onClick={() => setDialog('move')} />
          <BarButton icon={Tag} label="Tag" onClick={() => setDialog('tag')} />
          <BarButton icon={Star} label="Favourite" onClick={() => run({ action: 'favourite', ids }, 'Favourited')} />
          <BarButton icon={BookOpenCheck} label="Mark read" onClick={() => run({ action: 'markRead', ids }, 'Marked')} />
          {archived ? (
            <BarButton icon={ArchiveRestore} label="Unarchive" onClick={() => run({ action: 'unarchive', ids }, 'Restored')} />
          ) : (
            <BarButton icon={Archive} label="Archive" onClick={() => run({ action: 'archive', ids }, 'Archived')} />
          )}
          <BarButton icon={Trash2} label="Delete" danger onClick={() => setDialog('delete')} />
        </div>
        <button
          type="button"
          onClick={onDone}
          className="grid size-11 shrink-0 place-items-center rounded-xl text-ink-muted hover:bg-sunken hover:text-ink"
          aria-label="Clear selection"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>

      <Dialog open={dialog === 'move'} onClose={() => setDialog(null)} title={`Move ${ids.length} items`}>
        <CollectionSelect label="Collection" value={target} onChange={setTarget} noneLabel="No collection (library only)" />
        <DialogActions>
          <Button variant="secondary" onClick={() => setDialog(null)} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button onClick={() => run({ action: 'move', ids, collectionId: target }, 'Moved')} loading={bulk.isPending} className="w-full sm:w-auto">
            Move
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={dialog === 'tag'} onClose={() => setDialog(null)} title={`Tag ${ids.length} items`}>
        <TagInput value={tags} onChange={setTags} label="Tags to add" />
        <DialogActions>
          <Button variant="secondary" onClick={() => setDialog(null)} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button
            onClick={() => run({ action: 'addTags', ids, tags }, 'Tagged')}
            disabled={!tags.length}
            loading={bulk.isPending}
            className="w-full sm:w-auto"
          >
            Add tags
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        onConfirm={() => run({ action: 'delete', ids }, 'Deleted')}
        title={`Delete ${ids.length} items?`}
        message="They’ll be removed for good, including uploaded files. This can’t be undone."
        confirmLabel="Delete"
        danger
        loading={bulk.isPending}
      />
    </motion.div>
  );
}
