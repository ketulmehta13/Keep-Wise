import { useState } from 'react';
import { Link } from 'react-router';
import { Pencil, Tags, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageTransition } from '@/components/layout/PageTransition';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorState } from '@/components/ui/ErrorState';
import { LibraryTabs } from '@/features/items/components/LibraryTabs';
import { useDeleteTag, useRenameTag, useTags } from './hooks';
import type { Tag } from './api';

export default function TagsPage() {
  const tagsQuery = useTags();
  const { data: tags = [], isPending } = tagsQuery;
  const rename = useRenameTag();
  const remove = useDeleteTag();
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [deleting, setDeleting] = useState<Tag | null>(null);

  const visible = tags.filter((t) => t.name.includes(filter.trim().toLowerCase().replace(/^#/, '')));

  const saveRename = (from: string) => {
    const to = draft.trim();
    if (!to || to === from) return setEditing(null);
    rename.mutate(
      { from, to },
      {
        onSuccess: (res) => {
          toast.success(`Renamed to #${res.name}`);
          setEditing(null);
        },
        onError: (err) => toast.error(err.message),
      },
    );
  };

  return (
    <PageTransition>
      <p className="mb-1 text-sm text-ink-muted">Library</p>
      <LibraryTabs />
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold sm:text-4xl">Tags</h1>
          <p className="mt-1 text-sm text-ink-muted">Rename to merge duplicates; deleting a tag keeps the items.</p>
        </div>
        {tags.length > 0 && (
          <div className="sm:w-64">
            <Input label="Filter tags" hideLabel type="search" placeholder="Filter tags…" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
        )}
      </header>

      {isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-14 rounded-xl" />
          ))}
        </div>
      ) : tagsQuery.isError ? (
        <ErrorState title="Couldn’t load your tags" error={tagsQuery.error} onRetry={() => void tagsQuery.refetch()} retrying={tagsQuery.isFetching} />
      ) : tags.length === 0 ? (
        <EmptyState icon={Tags} title="No tags yet" description="Add tags to items and they’ll show up here. AI tagging arrives soon." />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {visible.map((tag) => (
            <li key={tag.name} className="flex min-h-14 items-center gap-2 px-3 py-2 sm:px-4">
              {editing === tag.name ? (
                <form
                  className="flex flex-1 flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveRename(tag.name);
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <Input label={`New name for ${tag.name}`} hideLabel autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} />
                  </div>
                  <Button type="submit" size="sm" className="h-10" loading={rename.isPending}>
                    Save
                  </Button>
                  <Button variant="ghost" size="sm" className="h-10" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <>
                  <Link
                    to={`/app?tag=${encodeURIComponent(tag.name)}`}
                    className="min-w-0 flex-1 truncate py-2 font-medium hover:text-accent"
                  >
                    #{tag.name}
                  </Link>
                  <span className="rounded-full bg-sunken px-2.5 py-0.5 text-xs tabular-nums text-ink-muted">
                    {tag.count} {tag.count === 1 ? 'item' : 'items'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(tag.name);
                      setDraft(tag.name);
                    }}
                    className="grid size-11 place-items-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink"
                    aria-label={`Rename tag ${tag.name}`}
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(tag)}
                    className="grid size-11 place-items-center rounded-lg text-ink-muted hover:bg-danger/10 hover:text-danger"
                    aria-label={`Delete tag ${tag.name}`}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </>
              )}
            </li>
          ))}
          {visible.length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-muted">No tags match “{filter}”.</li>}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={`Delete #${deleting?.name ?? ''}?`}
        message={`It’ll be removed from ${deleting?.count ?? 0} item(s). The items themselves are kept.`}
        confirmLabel="Delete tag"
        danger
        loading={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.name, {
            onSuccess: () => {
              toast.success('Tag deleted');
              setDeleting(null);
            },
            onError: (err) => toast.error(err.message),
          })
        }
      />
    </PageTransition>
  );
}
