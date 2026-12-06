import { memo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Archive, ArchiveRestore, BookOpenCheck, BookOpen, FileText, HardDriveDownload, Lock, Play, Sparkles, Star } from 'lucide-react';
import { useOfflineState } from '@/lib/offline/state';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { assetUrl, hostname, timeAgo } from '@/lib/format';
import { TagChip } from '@/components/ui/TagChip';
import { useUpdateItem } from '../hooks';
import { useClaudeEnabled } from '@/features/search/hooks';
import { TYPE_LABELS, type Item, type ItemPatch, type ItemStatus } from '../types';
import { TypeIcon } from './TypeIcon';

function StatusBadge({ status, aiPending }: { status: ItemStatus; aiPending: boolean }) {
  if (status === 'ready' && aiPending) {
    return (
      <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-[0.7rem] font-medium text-ink-muted" title="Claude is summarising and tagging this">
        <Sparkles className="size-3 animate-pulse" aria-hidden="true" /> AI
      </span>
    );
  }
  if (status === 'ready') return null;
  const failed = status === 'failed';
  return (
    <span
      className={cn(
        'ml-auto inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[0.7rem] font-medium',
        failed ? 'bg-danger/10 text-danger' : 'bg-accent-soft text-accent',
      )}
    >
      {!failed && <span className="size-1.5 animate-pulse rounded-full bg-current" aria-hidden="true" />}
      {failed ? 'Failed' : 'Processing'}
    </span>
  );
}

function CardAction({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className="grid size-10 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-sunken hover:text-ink pointer-coarse:size-11"
    >
      {children}
    </button>
  );
}

interface ItemCardProps {
  item: Item;
  selected: boolean;
  selectionMode: boolean;
  onToggleSelect: (id: string) => void;
}

export const ItemCard = memo(function ItemCard({ item, selected, selectionMode, onToggleSelect }: ItemCardProps) {
  const update = useUpdateItem();
  const claude = useClaudeEnabled();
  const offline = useOfflineState((s) => s.ids.has(item.id));
  const [coverFailed, setCoverFailed] = useState(false);
  const [faviconFailed, setFaviconFailed] = useState(false);

  const patch = (p: ItemPatch) => update.mutate({ id: item.id, patch: p }, { onError: (err) => toast.error(err.message) });

  const cover = !coverFailed ? (item.type === 'image' ? assetUrl(item.file?.url) : assetUrl(item.meta.coverImage)) : undefined;
  const source = item.meta.siteName ?? hostname(item.url) ?? TYPE_LABELS[item.type];
  const preview = item.summary || item.note || item.description || item.excerpt;
  const titleId = `item-title-${item.id}`;
  const extraTags = item.tags.length - 3;

  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        'group relative flex w-full flex-col overflow-hidden rounded-2xl border bg-surface transition-shadow hover:shadow-md',
        selected ? 'border-accent ring-2 ring-accent/40' : 'border-line',
      )}
    >
      {/* Selection: always shown in selection mode; on mouse devices also revealed on hover/focus. */}
      <label
        className={cn(
          'absolute left-2 top-2 z-30 grid size-11 cursor-pointer place-items-center',
          !selectionMode && !selected && 'pointer-coarse:hidden pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:opacity-100',
        )}
      >
        <span className="grid size-7 place-items-center rounded-md bg-surface/90 shadow-sm">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect(item.id)}
            aria-label={`Select “${item.title || 'Untitled'}”`}
            className="size-4 cursor-pointer accent-accent"
          />
        </span>
      </label>

      {cover ? (
        <div className="relative aspect-[16/9] overflow-hidden bg-sunken">
          <img
            src={cover}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setCoverFailed(true)}
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
          {item.type === 'youtube' && (
            <span className="absolute inset-0 grid place-items-center" aria-hidden="true">
              <span className="grid size-12 place-items-center rounded-full bg-ink/70 text-paper backdrop-blur-sm">
                <Play className="size-5 translate-x-px fill-current" />
              </span>
            </span>
          )}
        </div>
      ) : item.type === 'pdf' ? (
        <div className="grid aspect-[16/9] place-items-center bg-accent-soft text-accent" aria-hidden="true">
          <FileText className="size-10" />
        </div>
      ) : null}

      <div className="flex flex-1 flex-col gap-2 p-4">
        <div
          className={cn(
            'flex min-w-0 items-center gap-1.5 text-xs text-ink-muted',
            // The selection checkbox sits top-left; without a cover/PDF band above, it would cover this row.
            (selectionMode || selected) && !cover && item.type !== 'pdf' && 'pl-8',
          )}
        >
          {item.meta.favicon && !faviconFailed ? (
            <img
              src={item.meta.favicon}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setFaviconFailed(true)}
              className="size-3.5 shrink-0 rounded-sm"
            />
          ) : (
            <TypeIcon type={item.type} />
          )}
          <span className="truncate">{source}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={item.createdAt} className="shrink-0">
            {timeAgo(item.createdAt)}
          </time>
          {offline && (
            <span title="Available offline on this device" className="shrink-0 text-ink-muted">
              <HardDriveDownload className="size-3.5" aria-hidden="true" />
              <span className="sr-only">Available offline</span>
            </span>
          )}
          <StatusBadge status={item.status} aiPending={claude && item.aiStatus === 'pending'} />
          {item.linkHealth === 'dead' && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger" title="This link no longer works">
              Broken link
            </span>
          )}
          {item.isPrivate && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sunken px-1.5 py-0.5 text-[11px] font-medium text-ink-muted" title="Private — encrypted, only you can see it">
              <Lock className="size-3" aria-hidden="true" /> Private
            </span>
          )}
        </div>

        <h3 id={titleId} className="line-clamp-2 text-[1.05rem] font-semibold leading-snug">
          <Link
            to={`/app/items/${item.id}`}
            onClick={(e) => {
              if (selectionMode) {
                e.preventDefault();
                onToggleSelect(item.id);
              }
            }}
            className="rounded-sm after:absolute after:inset-0 after:z-10 focus:outline-none focus-visible:after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-accent"
          >
            {item.title || 'Untitled'}
          </Link>
        </h3>

        {preview && <p className="line-clamp-3 text-sm leading-relaxed text-ink-muted">{preview}</p>}

        {item.tags.length > 0 && (
          <div className="relative z-20 flex flex-wrap gap-1.5 pointer-coarse:gap-2">
            {item.tags.slice(0, 3).map((t) => (
              <TagChip key={t} name={t} to={`/app?tag=${encodeURIComponent(t)}`} />
            ))}
            {extraTags > 0 && <span className="px-1 text-xs text-ink-muted">+{extraTags}</span>}
          </div>
        )}

        <div className="relative z-20 -mb-1 -ml-2 mt-auto flex items-center pt-1">
          <CardAction
            label={item.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
            pressed={item.isFavourite}
            onClick={() => patch({ isFavourite: !item.isFavourite })}
          >
            <Star className={cn('size-[18px]', item.isFavourite && 'fill-accent text-accent')} aria-hidden="true" />
          </CardAction>
          <CardAction
            label={item.isRead ? 'Mark as unread' : 'Mark as read'}
            pressed={item.isRead}
            onClick={() => patch({ isRead: !item.isRead })}
          >
            {item.isRead ? (
              <BookOpenCheck className="size-[18px] text-success" aria-hidden="true" />
            ) : (
              <BookOpen className="size-[18px]" aria-hidden="true" />
            )}
          </CardAction>
          <CardAction
            label={item.isArchived ? 'Move back to library' : 'Archive'}
            onClick={() => {
              patch({ isArchived: !item.isArchived });
              toast.success(item.isArchived ? 'Moved back to library' : 'Archived');
            }}
          >
            {item.isArchived ? (
              <ArchiveRestore className="size-[18px]" aria-hidden="true" />
            ) : (
              <Archive className="size-[18px]" aria-hidden="true" />
            )}
          </CardAction>
          {!item.isRead && (
            <span className="ml-auto mr-1 size-2 rounded-full bg-accent" title="Unread">
              <span className="sr-only">Unread</span>
            </span>
          )}
        </div>
      </div>
    </article>
  );
});
