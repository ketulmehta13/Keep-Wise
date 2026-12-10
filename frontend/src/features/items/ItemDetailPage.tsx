import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Archive, ArchiveRestore, ArrowLeft, Bell, BookOpen, BookOpenCheck, Clock, ExternalLink, FileQuestion, FileText, Loader2, Lock, RotateCw, Sparkles, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { resetPhrase } from '@/lib/aiLimits';
import { PageTransition } from '@/components/layout/PageTransition';
import { EmptyState } from '@/components/ui/EmptyState';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Textarea } from '@/components/ui/Textarea';
import { cn } from '@/lib/cn';
import { ApiError } from '@/lib/api';
import { SmartImage } from '@/components/ui/SmartImage';
import { assetUrl, formatBytes, formatDate, formatDuration, hostname, timeAgo } from '@/lib/format';
import { CollectionSelect } from '@/features/collections/CollectionSelect';
import { TagInput } from '@/features/tags/TagInput';
import { useMovedToTrashToast } from '@/features/trash/api';
import { RemindDialog } from '@/features/reminders/RemindDialog';
import { formatReminder } from '@/lib/reminders';
import { toastUndone, useDeleteItem, useItem, useReprocessItem, useUpdateItem } from './hooks';
import { TYPE_LABELS, type Item, type ItemPatch } from './types';
import { TypeIcon } from './components/TypeIcon';
import { RelatedItems } from '@/features/discover/RelatedItems';
import { SuggestionBanner } from '@/features/discover/SuggestionBanner';

const CONTENT_LABEL: Record<Item['type'], string> = {
  link: 'Article text',
  youtube: 'Transcript & description',
  image: 'Text in image',
  pdf: 'Document text',
  note: 'Note',
};

function useAutosize(value: string, max = 600) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
  }, [value, max]);
  return ref;
}

export default function ItemDetailPage() {
  const { itemId = '' } = useParams();
  const { data: item, isPending, isError, error } = useItem(itemId);

  if (isPending) return <DetailSkeleton />;
  if (isError) {
    const missing = error instanceof ApiError && error.status === 404;
    return (
      <EmptyState
        icon={FileQuestion}
        title={missing ? 'Item not found' : 'Couldn’t load this item'}
        description={missing ? 'It may have been deleted.' : error.message}
        action={
          <Link to="/app" className={buttonClasses('secondary')}>
            Back to library
          </Link>
        }
      />
    );
  }
  // Keyed so local edit state resets when navigating between items.
  return <ItemDetail key={item.id} item={item} />;
}

function ItemDetail({ item }: { item: Item }) {
  const navigate = useNavigate();
  const location = useLocation();
  const update = useUpdateItem();
  const del = useDeleteItem();
  const movedToTrash = useMovedToTrashToast();
  const reprocess = useReprocessItem();
  const [reminding, setReminding] = useState(false);

  const patch = (p: ItemPatch, success?: string) =>
    update.mutate(
      { id: item.id, patch: p },
      { onSuccess: () => success && toast.success(success), onError: toastUndone },
    );

  const source = item.meta.siteName ?? hostname(item.url) ?? TYPE_LABELS[item.type];
  const openUrl = item.url ?? assetUrl(item.file?.url);
  const processing = item.status === 'pending' || item.status === 'processing';

  return (
    <PageTransition>
      <button
        type="button"
        // Back to wherever you came from inside the app; opened directly → the library.
        onClick={() => (location.key !== 'default' ? navigate(-1) : navigate('/app'))}
        className="-ml-2 inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-ink-muted hover:bg-sunken hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Back
      </button>

      <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_20rem] 2xl:gap-12">
        <article className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <TypeIcon type={item.type} className="size-4" />
              {source}
            </span>
            <span aria-hidden="true">·</span>
            <time dateTime={item.createdAt}>Saved {timeAgo(item.createdAt)}</time>
            {[
              item.meta.author && item.meta.author !== source ? `by ${item.meta.author}` : null,
              item.meta.durationSec ? formatDuration(item.meta.durationSec) : null,
              item.meta.readingTimeMin ? `${item.meta.readingTimeMin} min read` : null,
              item.meta.pageCount ? `${item.meta.pageCount} ${item.meta.pageCount === 1 ? 'page' : 'pages'}` : null,
            ]
              .filter(Boolean)
              .map((part) => (
                <span key={part} className="contents">
                  <span aria-hidden="true">·</span>
                  <span>{part}</span>
                </span>
              ))}
          </p>

          {/* Keyed by title so the box updates when processing replaces a placeholder title. */}
          <TitleEditor key={item.title} item={item} onSave={(title) => patch({ title })} />
          {item.description && !item.summary && item.type !== 'youtube' && (
            <p className="mt-2 max-w-3xl text-lg leading-relaxed text-ink-muted">{item.description}</p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {openUrl && (
              <a href={openUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses('primary', 'md', 'h-11')}>
                <ExternalLink className="size-4" aria-hidden="true" />
                {item.type === 'pdf' ? 'Open PDF' : item.type === 'image' ? 'Full size' : 'Open original'}
              </a>
            )}
            {item.type !== 'youtube' && item.status === 'ready' && (
              <Link to={`/app/items/${item.id}/read`} state={{ fromDetail: true }} className={buttonClasses('secondary', 'md', 'h-11')}>
                <BookOpen className="size-4" aria-hidden="true" /> Read
              </Link>
            )}
            <ToggleButton
              pressed={item.isFavourite}
              onClick={() => patch({ isFavourite: !item.isFavourite })}
              label={item.isFavourite ? 'Favourited' : 'Favourite'}
            >
              <Star className={cn('size-4', item.isFavourite && 'fill-accent text-accent')} aria-hidden="true" />
            </ToggleButton>
            <ToggleButton
              pressed={item.isRead}
              onClick={() => patch({ isRead: !item.isRead })}
              label={item.isRead ? 'Marked read' : 'Mark as read'}
            >
              {item.isRead ? (
                <BookOpenCheck className="size-4 text-success" aria-hidden="true" />
              ) : (
                <BookOpen className="size-4" aria-hidden="true" />
              )}
            </ToggleButton>
            <ToggleButton
              pressed={item.isArchived}
              onClick={() => patch({ isArchived: !item.isArchived }, item.isArchived ? 'Moved back to library' : 'Archived')}
              label={item.isArchived ? 'Unarchive' : 'Archive'}
            >
              {item.isArchived ? (
                <ArchiveRestore className="size-4" aria-hidden="true" />
              ) : (
                <Archive className="size-4" aria-hidden="true" />
              )}
            </ToggleButton>
            <ToggleButton
              pressed={!!item.remindAt}
              onClick={() => setReminding(true)}
              label={item.remindAt ? formatReminder(new Date(item.remindAt), new Date()) : 'Remind me'}
            >
              <Bell className={cn('size-4', item.remindAt && 'fill-accent text-accent')} aria-hidden="true" />
            </ToggleButton>
            {reminding && <RemindDialog item={item} open onClose={() => setReminding(false)} />}
            <Button variant="ghost" className="h-11 text-danger hover:text-danger" onClick={() =>
                del.mutate(item.id, {
                  onSuccess: () => {
                    movedToTrash([item.id]);
                    navigate('/app', { replace: true });
                  },
                  onError: (err) => toast.error(err.message),
                })
              }
              disabled={del.isPending}>
              <Trash2 className="size-4" aria-hidden="true" /> Delete
            </Button>
          </div>

          <div className="mt-6 flex flex-col gap-6">
            <Media item={item} />

            {processing && (
              <p className="flex items-start gap-3 rounded-xl border border-line bg-sunken px-4 py-3 text-sm text-ink-muted" role="status">
                <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden="true" />
                Fetching details. The summary, tags and extracted text will appear here once processing finishes.
              </p>
            )}
            {item.status === 'failed' && (
              <div
                role="alert"
                className="flex flex-col gap-3 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger sm:flex-row sm:items-center sm:justify-between"
              >
                <p>Couldn’t process this item{item.processingError ? `: ${item.processingError}` : '.'}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-10 shrink-0"
                  loading={reprocess.isPending}
                  onClick={() =>
                    reprocess.mutate(item.id, {
                      onSuccess: () => toast.success('Trying again…'),
                      onError: (err) => toast.error(err.message),
                    })
                  }
                >
                  <RotateCw className="size-4" aria-hidden="true" /> Retry
                </Button>
              </div>
            )}

            {item.status === 'ready' && item.aiStatus === 'pending' && !item.aiRetryAt && (
              <p className="flex items-start gap-3 rounded-xl border border-line bg-sunken px-4 py-3 text-sm text-ink-muted" role="status">
                <Sparkles className="mt-0.5 size-4 shrink-0 animate-pulse text-accent" aria-hidden="true" />
                AI is reading this to write a summary and suggest tags…
              </p>
            )}
            {item.status === 'ready' && item.aiStatus === 'pending' && item.aiRetryAt && (
              <div
                role="status"
                className="flex flex-col gap-3 rounded-xl border border-line bg-sunken px-4 py-3 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between"
              >
                <p className="flex items-start gap-3">
                  <Clock className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
                  <span>
                    <span className="font-medium text-ink">Summary pending.</span> {item.aiError ?? 'AI is busy right now.'} It’ll be
                    written automatically {resetPhrase(item.aiRetryAt)}. The item is saved and searchable meanwhile.
                  </span>
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-10 shrink-0"
                  loading={reprocess.isPending}
                  onClick={() => reprocess.mutate(item.id, { onError: (err) => toast.error(err.message) })}
                >
                  <RotateCw className="size-4" aria-hidden="true" /> Retry now
                </Button>
              </div>
            )}
            {item.aiStatus === 'failed' && (
              <div className="flex flex-col gap-3 rounded-xl border border-line bg-sunken px-4 py-3 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between">
                <p>AI summary unavailable{item.aiError ? `: ${item.aiError}` : '.'}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-10 shrink-0"
                  loading={reprocess.isPending}
                  onClick={() => reprocess.mutate(item.id, { onError: (err) => toast.error(err.message) })}
                >
                  <RotateCw className="size-4" aria-hidden="true" /> Try again
                </Button>
              </div>
            )}

            {item.aiSuggestion && !item.collectionId && <SuggestionBanner item={item} />}

            {item.summary && (
              <section aria-labelledby="summary-heading" className="rounded-2xl border border-line bg-surface p-5">
                <h2 id="summary-heading" className="mb-2 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-accent">
                  <Sparkles className="size-4" aria-hidden="true" /> Summary
                </h2>
                <p className="leading-relaxed">{item.summary}</p>
              </section>
            )}

            {item.type === 'note' ? (
              <NoteBody item={item} onSave={(content) => patch({ content }, 'Note saved')} saving={update.isPending} />
            ) : item.content ? (
              <details className="group rounded-2xl border border-line bg-surface">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-5 font-medium">
                  {CONTENT_LABEL[item.type]}
                  <span className="text-sm text-ink-muted group-open:hidden">Show</span>
                  <span className="hidden text-sm text-ink-muted group-open:inline">Hide</span>
                </summary>
                <div className="max-h-[60vh] overflow-y-auto whitespace-pre-wrap border-t border-line px-5 py-4 leading-relaxed text-ink-muted">
                  {item.content}
                </div>
              </details>
            ) : null}
          </div>
        </article>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start" aria-label="Item details">
          <Panel title="Organise">
            <div className="flex flex-col gap-4">
              {item.isPrivate ? (
                <p className="text-sm text-ink-muted">Private notes stay out of collections.</p>
              ) : (
                <CollectionSelect
                  value={item.collectionId}
                  onChange={(collectionId) => patch({ collectionId }, collectionId ? 'Moved' : 'Removed from collection')}
                />
              )}
              <TagInput value={item.tags} onChange={(tags) => patch({ tags })} />
            </div>
          </Panel>
          {item.type === 'note' && (
            <Panel title="Privacy">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-0.5 size-5 shrink-0 accent-[var(--kw-accent)]"
                  checked={item.isPrivate}
                  disabled={update.isPending}
                  onChange={(e) =>
                    patch(
                      e.target.checked ? { isPrivate: true, collectionId: null } : { isPrivate: false },
                      e.target.checked ? 'Note is now private and encrypted' : 'Note is no longer private',
                    )
                  }
                />
                <span className="text-sm">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Lock className="size-4" aria-hidden="true" /> Private note
                  </span>
                  <span className="mt-0.5 block text-ink-muted">
                    Encrypted at rest, visible only to you, never sent to AI or added to collections. The title stays searchable.
                  </span>
                </span>
              </label>
            </Panel>
          )}
          <Panel title="Your note">
            <PersonalNote item={item} onSave={(note) => patch({ note }, 'Note saved')} saving={update.isPending} />
          </Panel>
          <RelatedItems itemId={item.id} ready={item.status === 'ready' && item.aiStatus !== 'pending'} />
          <Panel title="Details">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-ink-muted">Type</dt>
              <dd>{TYPE_LABELS[item.type]}</dd>
              <dt className="text-ink-muted">Saved</dt>
              <dd>{formatDate(item.createdAt)}</dd>
              <dt className="text-ink-muted">Status</dt>
              <dd className="capitalize">{item.status}</dd>
              {item.category && (
                <>
                  <dt className="text-ink-muted">Category</dt>
                  <dd>{item.category}</dd>
                </>
              )}
              {item.file && (
                <>
                  <dt className="text-ink-muted">File</dt>
                  <dd className="min-w-0 truncate" title={item.file.originalName ?? undefined}>
                    {formatBytes(item.file.size)}
                  </dd>
                </>
              )}
              {item.url && (
                <>
                  <dt className="text-ink-muted">Link</dt>
                  <dd className="min-w-0 truncate">
                    <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                      {hostname(item.url)}
                    </a>
                  </dd>
                </>
              )}
            </dl>
          </Panel>
        </aside>
      </div>

    </PageTransition>
  );
}

function ToggleButton({ pressed, onClick, label, children }: { pressed: boolean; onClick: () => void; label: string; children: ReactNode }) {
  return (
    <Button variant="secondary" className={cn('h-11', pressed && 'border-accent/50')} aria-pressed={pressed} onClick={onClick}>
      {children}
      {label}
    </Button>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <h2 className="mb-3 font-sans text-xs font-semibold uppercase tracking-wider text-ink-muted">{title}</h2>
      {children}
    </section>
  );
}

/** Title edits in place: looks like a heading, saves on Enter or blur, Escape reverts. */
function TitleEditor({ item, onSave }: { item: Item; onSave: (title: string) => void }) {
  const [value, setValue] = useState(item.title);
  const ref = useAutosize(value, 400);
  const commit = () => {
    const next = value.trim();
    if (next && next !== item.title) onSave(next);
    else setValue(item.title);
  };

  return (
    <>
      <h1 className="sr-only">{item.title || 'Untitled'}</h1>
      <textarea
        ref={ref}
        aria-label="Title"
        rows={1}
        value={value}
        maxLength={500}
        onChange={(e) => setValue(e.target.value.replace(/\n/g, ' '))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === 'Escape') {
            setValue(item.title);
            requestAnimationFrame(() => e.currentTarget?.blur());
          }
        }}
        className="-mx-2 mt-2 block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-lg border border-transparent bg-transparent px-2 py-1 font-display text-3xl font-semibold leading-tight tracking-tight text-ink hover:border-line focus:border-accent focus:outline-none sm:text-4xl"
      />
    </>
  );
}

function NoteBody({ item, onSave, saving }: { item: Item; onSave: (content: string) => void; saving: boolean }) {
  const [value, setValue] = useState(item.content ?? '');
  const ref = useAutosize(value, 2000);
  const dirty = value !== (item.content ?? '');
  return (
    <div className="flex flex-col gap-3">
      <label htmlFor="note-body" className="sr-only">
        Note
      </label>
      <textarea
        id="note-body"
        ref={ref}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="min-h-48 w-full resize-none rounded-2xl border border-line bg-surface p-5 text-base leading-relaxed text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
      />
      {dirty && (
        <div className="flex gap-2 self-end">
          <Button variant="ghost" onClick={() => setValue(item.content ?? '')}>
            Discard
          </Button>
          <Button onClick={() => onSave(value)} loading={saving}>
            Save note
          </Button>
        </div>
      )}
    </div>
  );
}

function PersonalNote({ item, onSave, saving }: { item: Item; onSave: (note: string) => void; saving: boolean }) {
  const [value, setValue] = useState(item.note);
  const dirty = value !== item.note;
  return (
    <div className="flex flex-col gap-2">
      <Textarea
        label="Why you saved this"
        hideLabel
        rows={3}
        placeholder="Why you saved this, what to remember…"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      {dirty && (
        <Button size="sm" className="h-10 self-end" onClick={() => onSave(value)} loading={saving}>
          Save
        </Button>
      )}
    </div>
  );
}

function Media({ item }: { item: Item }) {
  if (item.type === 'youtube' && item.meta.youtubeId) {
    return (
      <div className="aspect-video overflow-hidden rounded-2xl border border-line bg-ink">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${item.meta.youtubeId}`}
          title={`YouTube video: ${item.title}`}
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          className="size-full"
        />
      </div>
    );
  }
  if (item.type === 'image' && item.file) {
    return (
      <SmartImage
        src={item.file.url}
        width={960}
        height={540}
        alt={item.title}
        eager
        className="mx-auto h-auto max-h-[75vh] w-auto max-w-full rounded-2xl border border-line object-contain"
      />
    );
  }
  if (item.type === 'pdf' && item.file) {
    return (
      <a
        href={assetUrl(item.file.url)}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-5 hover:bg-sunken"
      >
        <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <FileText className="size-7" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-medium">{item.file.originalName ?? item.title}</span>
          <span className="text-sm text-ink-muted">PDF · {formatBytes(item.file.size)} · Tap to open</span>
        </span>
      </a>
    );
  }
  if (item.meta.coverImage) {
    return (
      <div className="aspect-video w-full overflow-hidden rounded-2xl border border-line bg-sunken">
        <SmartImage src={item.meta.coverImage} width={960} height={540} eager className="size-full object-cover" />
      </div>
    );
  }
  return null;
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading item" className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-3/4" />
        <div className="flex gap-2">
          <Skeleton className="h-11 w-32" />
          <Skeleton className="h-11 w-28" />
        </div>
        <Skeleton className="aspect-video w-full rounded-2xl" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-32 rounded-2xl" />
      </div>
    </div>
  );
}
