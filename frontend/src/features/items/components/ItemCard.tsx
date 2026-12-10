import { memo, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Archive, ArchiveRestore, Bell, BookOpen, BookOpenCheck, Clock, FileText, HardDriveDownload, Lock, MoreHorizontal, Pin, PinOff, Play, Sparkles, Star } from 'lucide-react';
import { useOfflineState } from '@/lib/offline/state';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { SmartImage } from '@/components/ui/SmartImage';
import { hostname } from '@/lib/format';
import { TagChip } from '@/components/ui/TagChip';
import { Menu, menuItemClass } from '@/components/ui/Menu';
import type { LibraryLayout } from '@/stores/ui.store';
import { toastUndone, usePrefetchItem, useUpdateItem } from '../hooks';
import { isPlaceholder } from '../optimistic';
import { useClaudeEnabled } from '@/features/search/hooks';
import { TYPE_LABELS, type Item, type ItemPatch, type ItemStatus } from '../types';
import { TypeIcon } from './TypeIcon';
import { RemindDialog } from '@/features/reminders/RemindDialog';
import { formatReminder, isDue } from '@/lib/reminders';
import { ITEMS_MIME, dragIds, encodeDragIds } from '@/lib/dragItems';

const MAX_TAGS = 2;

function StatusBadge({ status, aiPending, aiWaiting }: { status: ItemStatus; aiPending: boolean; aiWaiting: boolean }) {
  if (status === 'ready' && aiPending && aiWaiting) {
    return (
      <span
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-[0.7rem] font-medium text-ink-muted"
        title="Summary pending: it will be written later"
      >
        <Clock className="size-3" aria-hidden="true" /> Summary pending
      </span>
    );
  }
  if (status === 'ready' && aiPending) {
    return (
      <span
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-[0.7rem] font-medium text-ink-muted"
        title="Summarising and tagging"
      >
        <Sparkles className="size-3 animate-pulse" aria-hidden="true" /> AI
      </span>
    );
  }
  if (status === 'ready') return null;
  const failed = status === 'failed';
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[0.7rem] font-medium',
        failed ? 'bg-danger/10 text-danger' : 'bg-accent-soft text-accent',
      )}
    >
      {!failed && <span className="size-1.5 animate-pulse rounded-full bg-current" aria-hidden="true" />}
      {failed ? 'Failed' : 'Processing'}
    </span>
  );
}

/** Cover image, or a calm placeholder with the item's type, at a fixed aspect ratio. */
/** Card image sizes in CSS px (grid cards are ≤ ~480 px wide; list thumbnails 128 px). */
const THUMB = { grid: { width: 480, height: 270 }, list: { width: 128, height: 80 } } as const;

function Thumbnail({ item, layout }: { item: Item; layout: LibraryLayout }) {
  const [failed, setFailed] = useState(false);
  const src = failed ? undefined : item.type === 'image' ? item.file?.url : item.meta.coverImage;
  const box = cn(
    'relative shrink-0 overflow-hidden bg-sunken',
    layout === 'grid' ? 'aspect-[16/9] w-full rounded-t-2xl' : 'aspect-[4/3] w-20 rounded-lg sm:aspect-[16/10] sm:w-32',
  );
  const placeholderIcon =
    item.type === 'pdf' ? <FileText className="size-8" /> : <TypeIcon type={item.type} className={layout === 'grid' ? 'size-8' : 'size-6'} />;

  if (!src) {
    return (
      // On phones (one column) a full 16:9 placeholder is mostly empty space; keep it slim there.
      <div className={cn(box, layout === 'grid' && 'max-sm:aspect-[3/1]', 'grid place-items-center', item.type === 'pdf' ? 'bg-accent-soft text-accent' : 'text-ink-faint')} aria-hidden="true">
        {placeholderIcon}
      </div>
    );
  }
  return (
    <div className={box}>
      {/* The icon shows through until the image has loaded. */}
      <span className="absolute inset-0 grid place-items-center text-ink-faint" aria-hidden="true">
        {placeholderIcon}
      </span>
      <SmartImage
        src={src}
        {...THUMB[layout]}
        fallback={<FailedThumb onFail={() => setFailed(true)} />}
        className="relative size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
      {item.type === 'youtube' && (
        <span className="absolute inset-0 grid place-items-center" aria-hidden="true">
          <span className={cn('grid place-items-center rounded-full bg-ink/70 text-paper backdrop-blur-sm', layout === 'grid' ? 'size-12' : 'size-8')}>
            <Play className={cn('translate-x-px fill-current', layout === 'grid' ? 'size-5' : 'size-3.5')} />
          </span>
        </span>
      )}
    </div>
  );
}

/** When every image source fails, fall back to the plain placeholder card. */
function FailedThumb({ onFail }: { onFail: () => void }) {
  useEffect(onFail, [onFail]);
  return null;
}

/** Pin / favourite / read / archive, tucked into a "⋯" menu so the card stays quiet. */
function CardMenu({ item, onPatch, onRemind }: { item: Item; onPatch: (p: ItemPatch) => void; onRemind: () => void }) {
  return (
    <Menu
      label={`Actions for “${item.title || 'Untitled'}”`}
      menuLabel="Item actions"
      className="w-52"
      buttonClassName="grid size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-sunken hover:text-ink pointer-coarse:size-11"
      button={<MoreHorizontal className="size-[18px]" aria-hidden="true" />}
    >
      {(close) => {
        const act = (p: ItemPatch, message?: string) => () => {
          onPatch(p);
          if (message) toast.success(message);
          close();
        };
        return (
          <>
            <button
              type="button"
              role="menuitem"
              className={menuItemClass}
              onClick={act({ isPinned: !item.isPinned }, item.isPinned ? 'Unpinned' : 'Pinned to the top')}
            >
              {item.isPinned ? <PinOff className="size-4 text-ink-muted" aria-hidden="true" /> : <Pin className="size-4 text-ink-muted" aria-hidden="true" />}
              {item.isPinned ? 'Unpin' : 'Pin to top'}
            </button>
            <button
              type="button"
              role="menuitem"
              className={menuItemClass}
              onClick={() => {
                close();
                onRemind();
              }}
            >
              <Bell className="size-4 text-ink-muted" aria-hidden="true" />
              {item.remindAt ? 'Change reminder…' : 'Remind me…'}
            </button>
            <button type="button" role="menuitem" className={menuItemClass} onClick={act({ isFavourite: !item.isFavourite })}>
              <Star className={cn('size-4', item.isFavourite ? 'fill-accent text-accent' : 'text-ink-muted')} aria-hidden="true" />
              {item.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
            </button>
            <button type="button" role="menuitem" className={menuItemClass} onClick={act({ isRead: !item.isRead })}>
              {item.isRead ? (
                <BookOpen className="size-4 text-ink-muted" aria-hidden="true" />
              ) : (
                <BookOpenCheck className="size-4 text-ink-muted" aria-hidden="true" />
              )}
              {item.isRead ? 'Mark as unread' : 'Mark as read'}
            </button>
            <button
              type="button"
              role="menuitem"
              className={menuItemClass}
              onClick={act({ isArchived: !item.isArchived }, item.isArchived ? 'Moved back to library' : 'Archived')}
            >
              {item.isArchived ? (
                <ArchiveRestore className="size-4 text-ink-muted" aria-hidden="true" />
              ) : (
                <Archive className="size-4 text-ink-muted" aria-hidden="true" />
              )}
              {item.isArchived ? 'Move back to library' : 'Archive'}
            </button>
          </>
        );
      }}
    </Menu>
  );
}

interface ItemCardProps {
  item: Item;
  selected: boolean;
  /** The whole selection, passed to selected cards so dragging one moves them all. */
  dragSelection?: ReadonlySet<string>;
  selectionMode: boolean;
  onToggleSelect: (id: string) => void;
  layout?: LibraryLayout;
}

/**
 * One card for grid and list views: thumbnail, title, site, up to two tags and a status
 * pill while processing. The summary appears on hover/focus (mouse devices) and in the
 * detail view, not on every card.
 */
export const ItemCard = memo(function ItemCard({ item, selected, dragSelection, selectionMode, onToggleSelect, layout = 'grid' }: ItemCardProps) {
  const update = useUpdateItem();
  const claude = useClaudeEnabled();
  const offline = useOfflineState((s) => s.ids.has(item.id));
  const [faviconFailed, setFaviconFailed] = useState(false);
  const prefetch = usePrefetchItem();
  const [reminding, setReminding] = useState(false);

  const patch = (p: ItemPatch) => update.mutate({ id: item.id, patch: p }, { onError: toastUndone });

  const source = item.meta.siteName ?? hostname(item.url) ?? TYPE_LABELS[item.type];
  const summary = item.summary || item.description || item.excerpt;
  const titleId = `item-title-${item.id}`;
  const extraTags = item.tags.length - MAX_TAGS;
  const grid = layout === 'grid';

  return (
    <article
      aria-labelledby={titleId}
      // A just-saved card shown before the server answers: visible, not yet clickable.
      aria-busy={isPlaceholder(item.id) || undefined}
      // Drag onto a collection in the sidebar or on the Collections page to file it there.
      draggable={!isPlaceholder(item.id)}
      onDragStart={(e) => {
        const ids = dragIds(item.id, selected, dragSelection);
        e.dataTransfer.setData(ITEMS_MIME, encodeDragIds(ids));
        e.dataTransfer.effectAllowed = 'copyMove';
        if (ids.length > 1) setCountDragImage(e.dataTransfer, ids.length);
      }}
      className={cn(
        'group relative flex w-full rounded-2xl border bg-surface transition-shadow hover:shadow-md',
        isPlaceholder(item.id) && 'pointer-events-none animate-pulse',
        grid ? 'flex-col' : 'items-center gap-3 p-2.5 sm:gap-4',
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

      <Thumbnail item={item} layout={layout} />

      <div className={cn('flex min-w-0 flex-1 flex-col gap-1.5', grid && 'p-4 pt-3')}>
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
          {item.meta.favicon && !faviconFailed ? (
            <img
              src={item.meta.favicon}
              alt=""
              width={14}
              height={14}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setFaviconFailed(true)}
              className="size-3.5 shrink-0 rounded-sm"
            />
          ) : (
            <TypeIcon type={item.type} />
          )}
          <span className="truncate">{source}</span>
          <span className="ml-auto flex shrink-0 items-center gap-1.5">
            {item.remindAt && (
              <Bell
                className={cn('size-3.5', isDue(item.remindAt) ? 'fill-accent text-accent' : 'text-ink-muted')}
                aria-label={`Reminder: ${formatReminder(new Date(item.remindAt), new Date())}`}
                role="img"
              />
            )}
            {item.isPinned && <Pin className="size-3.5 fill-accent text-accent" aria-label="Pinned" role="img" />}
            {item.isFavourite && <Star className="size-3.5 fill-accent text-accent" aria-label="Favourite" role="img" />}
            {offline && <HardDriveDownload className="size-3.5" aria-label="Available offline" role="img" />}
            {item.isPrivate && <Lock className="size-3.5" aria-label="Private — encrypted, only you can see it" role="img" />}
            {item.linkHealth === 'dead' && (
              <span className="rounded-full bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger" title="This link no longer works">
                Broken link
              </span>
            )}
            <StatusBadge status={item.status} aiPending={claude && item.aiStatus === 'pending'} aiWaiting={Boolean(item.aiRetryAt)} />
          </span>
        </div>

        <h3 id={titleId} className={cn('font-semibold leading-snug', grid ? 'line-clamp-2 text-[1.05rem]' : 'line-clamp-2 text-[0.95rem] sm:line-clamp-1')}>
          <Link
            to={`/app/items/${item.id}`}
            onPointerEnter={() => prefetch(item.id)}
            onFocus={() => prefetch(item.id)}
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
          {!item.isRead && (
            <span className="ml-1.5 inline-block size-2 rounded-full bg-accent align-middle" title="Unread">
              <span className="sr-only">(unread)</span>
            </span>
          )}
        </h3>

        <div className={cn('flex min-h-9 items-center gap-2', grid && 'mt-auto pt-1')}>
          <div className="relative z-20 flex min-w-0 flex-1 flex-wrap gap-1.5 pointer-coarse:gap-2">
            {item.tags.slice(0, MAX_TAGS).map((t) => (
              <TagChip key={t} name={t} to={`/app?tag=${encodeURIComponent(t)}`} />
            ))}
            {extraTags > 0 && (
              <span className="self-center px-1 text-xs text-ink-muted" title={item.tags.slice(MAX_TAGS).join(', ')}>
                +{extraTags}
              </span>
            )}
          </div>
          <div className="relative z-20 -mr-1.5 shrink-0">
            <CardMenu item={item} onPatch={patch} onRemind={() => setReminding(true)} />
            {reminding && <RemindDialog item={item} open onClose={() => setReminding(false)} />}
          </div>
        </div>
      </div>

      {/* Summary preview on hover / keyboard focus (mouse devices). The detail view always shows it. */}
      {summary && (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-x-3 top-full z-40 mt-1 hidden rounded-xl border border-line bg-surface p-3 text-sm leading-relaxed text-ink-muted opacity-0 shadow-lg transition-opacity duration-150',
            'pointer-fine:block pointer-fine:group-hover:opacity-100 pointer-fine:group-hover:delay-500 pointer-fine:group-has-[a:focus-visible]:opacity-100',
            // Never on top of the card's own ⋯ menu.
            'group-has-[[aria-expanded=true]]:hidden!',
          )}
        >
          <p className="line-clamp-5">{summary}</p>
        </div>
      )}
    </article>
  );
});

/** A small "3 items" chip as the drag image when several cards move together. */
function setCountDragImage(dt: DataTransfer, count: number) {
  const chip = document.createElement('div');
  chip.textContent = `${count} items`;
  chip.style.cssText =
    'position:fixed;top:-100px;left:-100px;padding:6px 12px;border-radius:9999px;background:#c2410c;color:#fff;font:600 13px system-ui,sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.2)';
  document.body.appendChild(chip);
  dt.setDragImage(chip, 16, 16);
  setTimeout(() => chip.remove(), 0);
}
