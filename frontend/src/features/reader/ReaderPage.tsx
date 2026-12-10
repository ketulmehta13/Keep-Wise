import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import DOMPurify from 'dompurify';
import { ArrowLeft, BookOpenCheck, ExternalLink, Highlighter, MessageSquarePlus, Minus, Plus, Trash2, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { persist } from 'zustand/middleware';
import { create } from 'zustand';
import { cn } from '@/lib/cn';
import { hostname } from '@/lib/format';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Textarea } from '@/components/ui/Textarea';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { itemKeys, useItem, useUpdateItem } from '@/features/items/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { isNetworkError, queueChange } from '@/lib/offline';
import { OFFLINE_FORBID_TAGS } from '@/lib/offline/logic';
import { useOnline } from '@/lib/online';
import type { Item } from '@/features/items/types';
import { useHighlightMutations, useHighlights, useReader } from './hooks';
import { saveProgress, saveProgressOnExit, type Highlight, type HighlightColor, type ReaderContent } from './api';
import { applyHighlights, selectionToSelector, textToHtml } from './highlighting';
import { ListenButton, ReadAloudBar } from './ReadAloud';
import { useReadAloud } from './useReadAloud';

const SIZES = ['text-base', 'text-[1.075rem]', 'text-[1.2rem]', 'text-[1.35rem]'] as const;
const useReaderPrefs = create<{ size: number; setSize: (n: number) => void }>()(
  persist((set) => ({ size: 1, setSize: (size) => set({ size }) }), { name: 'kw-reader' }),
);

const COLORS: Array<{ value: HighlightColor; label: string; swatch: string }> = [
  { value: 'yellow', label: 'Yellow', swatch: '#fde68a' },
  { value: 'green', label: 'Green', swatch: '#bbf7d0' },
  { value: 'blue', label: 'Blue', swatch: '#bfdbfe' },
  { value: 'pink', label: 'Pink', swatch: '#fbcfe8' },
  { value: 'orange', label: 'Orange', swatch: '#fed7aa' },
];

export default function ReaderPage() {
  const { itemId = '' } = useParams();
  const item = useItem(itemId);
  const reader = useReader(itemId);
  const highlights = useHighlights(itemId);

  if (item.isPending || reader.isPending) {
    return (
      <div className="mx-auto flex max-w-[68ch] flex-col gap-4" aria-busy="true" aria-label="Loading article">
        <Skeleton className="h-10 w-3/4" />
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-4 w-full" />
        ))}
      </div>
    );
  }
  if (item.isError || reader.isError) {
    if (isNetworkError(item.error ?? reader.error)) {
      return (
        <EmptyState
          icon={WifiOff}
          title="This article isn’t on this device"
          description="Your newest unread articles are kept for offline reading. This one will open when you’re back online."
        />
      );
    }
    return <EmptyState icon={BookOpenCheck} title="Can’t open this in the reader" description={(item.error ?? reader.error)?.message} />;
  }
  return <ReaderView key={itemId} item={item.data} content={reader.data} highlights={highlights.data ?? []} />;
}

function ReaderView({ item, content, highlights }: { item: Item; content: ReaderContent; highlights: Highlight[] }) {
  const articleRef = useRef<HTMLDivElement>(null);
  const { size, setSize } = useReaderPrefs();
  const navigate = useNavigate();
  const location = useLocation();
  // Opened from the item page → go back to it (no Back/Details loop); otherwise swap the reader for it.
  const toDetails = () =>
    (location.state as { fromDetail?: boolean } | null)?.fromDetail ? navigate(-1) : navigate(`/app/items/${item.id}`, { replace: true });
  const { create: createHl, update: updateHl, remove: removeHl } = useHighlightMutations(item.id);
  const updateItem = useUpdateItem();
  const qc = useQueryClient();
  const online = useOnline();
  const [selection, setSelection] = useState<ReturnType<typeof selectionToSelector>>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [progress, setProgress] = useState(content.readingProgress);
  const readAloud = useReadAloud(articleRef, item.title);

  // Sanitise again in the browser (defence in depth) — the server already cleaned it.
  // Offline: text only. Media can't load and links can't open, so they're dropped (a link keeps its text).
  const html = useMemo(() => {
    const source = content.contentHtml ?? textToHtml(content.content || item.summary || item.description || '');
    const forbid = ['style', 'script', 'iframe', 'form', 'input', 'button', ...(online ? [] : OFFLINE_FORBID_TAGS)];
    return DOMPurify.sanitize(source, { FORBID_TAGS: forbid, FORBID_ATTR: ['style'] });
  }, [content, item.summary, item.description, online]);

  useLayoutEffect(() => {
    const el = articleRef.current;
    if (!el) return;
    el.innerHTML = html;
    applyHighlights(el, highlights);
  }, [html, highlights]);

  // Deep link to one highlight: scroll once its <mark> exists (highlights may arrive after the text).
  const jumpTo = new URLSearchParams(location.search).get('h');
  const jumped = useRef(false);
  useEffect(() => {
    if (!jumpTo || jumped.current) return;
    const mark = articleRef.current?.querySelector<HTMLElement>(`mark[data-hid="${CSS.escape(jumpTo)}"]`);
    if (!mark) return;
    jumped.current = true;
    mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
    mark.focus({ preventScroll: true });
  }, [jumpTo, highlights]);

  // Text selection → floating highlight toolbar.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const onChange = () => {
      clearTimeout(t);
      t = setTimeout(() => articleRef.current && setSelection(selectionToSelector(articleRef.current)), 120);
    };
    document.addEventListener('selectionchange', onChange);
    return () => {
      clearTimeout(t);
      document.removeEventListener('selectionchange', onChange);
    };
  }, []);

  // Reading progress + time: restore position, report every 20s and when leaving.
  useEffect(() => {
    const el = articleRef.current;
    if (!el) return;
    let current = content.readingProgress;
    let seconds = 0;
    let lastActivity = Date.now();
    let lastSent = current;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      const total = rect.height - window.innerHeight * 0.6;
      current = total <= 0 ? 1 : Math.min(1, Math.max(0, (window.innerHeight * 0.4 - rect.top) / total));
      setProgress(current);
      lastActivity = Date.now();
    };

    // Opened with ?h=… (a link to a highlight): jump to that highlight instead of the saved position.
    if (!new URLSearchParams(window.location.search).has('h') && current > 0.02 && current < 0.95) {
      const rect = el.getBoundingClientRect();
      window.scrollTo({ top: window.scrollY + rect.top + current * (rect.height - window.innerHeight * 0.6) - window.innerHeight * 0.4 });
      toast('Picked up where you left off', { duration: 2500 });
    }
    measure();

    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const tick = setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - lastActivity < 120_000) seconds += 5;
    }, 5_000);
    const flush = setInterval(() => {
      if (!seconds && Math.abs(current - lastSent) < 0.01) return;
      void saveProgress(item.id, Math.round(current * 1000) / 1000, seconds).catch(() => undefined);
      lastSent = current;
      seconds = 0;
    }, 20_000);
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      saveProgressOnExit(item.id, current, seconds);
      lastSent = current;
      seconds = 0;
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onHide);
      clearInterval(tick);
      clearInterval(flush);
      cancelAnimationFrame(frame);
      saveProgressOnExit(item.id, current, seconds);
    };
  }, [item.id, content.readingProgress]);

  const addHighlight = (color: HighlightColor, withNote = false) => {
    if (!selection) return;
    createHl.mutate(
      { color, selector: selection },
      {
        onSuccess: (h) => {
          window.getSelection()?.removeAllRanges();
          setSelection(null);
          if (withNote) setActiveId(h.id);
        },
        onError: (err) => toast.error(err.message),
      },
    );
  };

  const openMark = (target: EventTarget) => {
    const mark = (target as HTMLElement).closest?.('mark[data-hid]') as HTMLElement | null;
    if (mark?.dataset.hid) setActiveId(mark.dataset.hid);
  };

  const markRead = () =>
    updateItem.mutate(
      { id: item.id, patch: { isRead: true } },
      {
        onSuccess: () => toast.success('Marked as read'),
        onError: async (err) => {
          // Offline: queue it, and show it as read now (the hook has already rolled back its optimistic copy).
          if (isNetworkError(err) && (await queueChange({ kind: 'read', itemId: item.id }))) {
            qc.setQueryData<Item>(itemKeys.detail(item.id), (d) => (d ? { ...d, isRead: true } : d));
            toast.success('Marked as read. It’ll sync when you’re back online.');
          } else toast.error(err.message);
        },
      },
    );

  const active = highlights.find((h) => h.id === activeId);
  const source = item.meta.siteName ?? hostname(item.url);

  return (
    <div>
      <div
        className="fixed inset-x-0 top-0 z-50 h-0.5 origin-left bg-accent transition-transform"
        style={{ transform: `scaleX(${progress})` }}
        role="progressbar"
        aria-label="Reading progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
      />

      <div className="mx-auto mb-6 flex max-w-6xl flex-wrap items-center gap-2">
        <button type="button" onClick={toDetails} className={buttonClasses('ghost', 'sm', 'h-10 -ml-2')}>
          <ArrowLeft className="size-4" aria-hidden="true" /> Details
        </button>
        {!online && (
          <span className="flex items-center gap-1.5 rounded-full bg-sunken px-2.5 py-1 text-xs text-ink-muted">
            <WifiOff className="size-3.5" aria-hidden="true" /> Offline copy · text only · changes sync later
          </span>
        )}
        <div className="ml-auto flex items-center gap-1" role="group" aria-label="Text size">
          <Button variant="ghost" size="icon" className="size-10" onClick={() => setSize(Math.max(0, size - 1))} disabled={size === 0} aria-label="Smaller text">
            <Minus className="size-4" aria-hidden="true" />
          </Button>
          <span className="w-8 text-center font-display text-sm" aria-hidden="true">Aa</span>
          <Button variant="ghost" size="icon" className="size-10" onClick={() => setSize(Math.min(SIZES.length - 1, size + 1))} disabled={size === SIZES.length - 1} aria-label="Larger text">
            <Plus className="size-4" aria-hidden="true" />
          </Button>
        </div>
        {html && <ListenButton control={readAloud} />}
        <Button variant="secondary" size="sm" className="h-10 lg:hidden" onClick={() => setListOpen(true)}>
          <Highlighter className="size-4" aria-hidden="true" /> {highlights.length}
          <span className="sr-only">highlights</span>
        </Button>
        {item.url && online && (
          <a href={item.url} target="_blank" rel="noopener noreferrer" className={buttonClasses('secondary', 'sm', 'h-10')}>
            <ExternalLink className="size-4" aria-hidden="true" /> <span className="hidden sm:inline">Original</span>
          </a>
        )}
      </div>

      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <article className="mx-auto w-full max-w-[68ch] pb-24" aria-labelledby="reader-title">
          {source && <p className="mb-2 text-sm text-ink-muted">{source}</p>}
          <h1 id="reader-title" className="text-3xl font-semibold leading-tight sm:text-4xl">
            {item.title}
          </h1>
          {(item.meta.author || item.meta.readingTimeMin) && (
            <p className="mt-3 text-sm text-ink-muted">
              {[item.meta.author, item.meta.readingTimeMin ? `${item.meta.readingTimeMin} min read` : null].filter(Boolean).join(' · ')}
            </p>
          )}
          <p className="sr-only">Select text to highlight it. Highlights are buttons you can open to add a note.</p>
          <div
            ref={articleRef}
            className={cn('kw-prose mt-8', SIZES[size])}
            onClick={(e: MouseEvent) => openMark(e.target)}
            onKeyDown={(e: KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') openMark(e.target);
            }}
          />
          {!html && <p className="text-ink-muted">There’s no readable text for this item yet.</p>}

          <div className="mt-14 flex flex-col items-center gap-3 border-t border-line pt-8 text-center">
            <p className="font-display text-lg">You’ve reached the end</p>
            {item.isRead ? (
              <p className="flex items-center gap-2 text-sm text-success">
                <BookOpenCheck className="size-4" aria-hidden="true" /> Marked as read
              </p>
            ) : (
              <Button onClick={markRead}>
                <BookOpenCheck className="size-4" aria-hidden="true" /> Mark as read
              </Button>
            )}
          </div>
        </article>

        <aside className="hidden lg:block" aria-label="Highlights">
          <div className="sticky top-24 max-h-[calc(100dvh-8rem)] overflow-y-auto">
            <HighlightList highlights={highlights} onOpen={setActiveId} />
          </div>
        </aside>
      </div>

      <ReadAloudBar control={readAloud} hidden={!!selection} />

      {selection && (
        <div
          role="toolbar"
          aria-label="Highlight selection"
          className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          onMouseDown={(e) => e.preventDefault() /* keep the text selected */}
        >
          <div className="flex items-center gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-xl">
            <Highlighter className="mx-1.5 size-4 text-ink-muted" aria-hidden="true" />
            {COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => addHighlight(c.value)}
                className="grid size-11 place-items-center rounded-xl hover:bg-sunken"
                aria-label={`Highlight in ${c.label.toLowerCase()}`}
              >
                <span className="size-6 rounded-full border border-ink/10" style={{ backgroundColor: c.swatch }} />
              </button>
            ))}
            <Button variant="ghost" size="sm" className="h-11" onClick={() => addHighlight('yellow', true)}>
              <MessageSquarePlus className="size-4" aria-hidden="true" /> <span className="hidden sm:inline">Add note</span>
            </Button>
          </div>
        </div>
      )}

      <Dialog open={listOpen} onClose={() => setListOpen(false)} title={`Highlights (${highlights.length})`}>
        <HighlightList
          highlights={highlights}
          onOpen={(id) => {
            setListOpen(false);
            setActiveId(id);
          }}
        />
      </Dialog>

      <Dialog open={Boolean(active)} onClose={() => setActiveId(null)} title="Highlight">
        {active && (
          <HighlightEditor
            key={active.id}
            highlight={active}
            saving={updateHl.isPending}
            onSave={(patch) => updateHl.mutate({ id: active.id, ...patch }, { onSuccess: () => setActiveId(null), onError: (err) => toast.error(err.message) })}
            onDelete={() => removeHl.mutate(active.id, { onSuccess: () => setActiveId(null), onError: (err) => toast.error(err.message) })}
          />
        )}
      </Dialog>
    </div>
  );
}

function HighlightList({ highlights, onOpen }: { highlights: Highlight[]; onOpen: (id: string) => void }) {
  if (!highlights.length) {
    return <p className="text-sm text-ink-muted">Select any text to highlight it. Your highlights and notes appear here.</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {highlights.map((h) => (
        <li key={h.id}>
          <button
            type="button"
            onClick={() => {
              onOpen(h.id);
              document.querySelector(`mark[data-hid="${h.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
            className="w-full rounded-xl border border-line bg-surface p-3 text-left text-sm hover:bg-sunken"
          >
            <span className={cn('kw-hl line-clamp-3', `kw-hl-${h.color}`)}>{h.text}</span>
            {h.note && <span className="mt-2 block text-ink-muted">{h.note}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

function HighlightEditor({
  highlight,
  saving,
  onSave,
  onDelete,
}: {
  highlight: Highlight;
  saving: boolean;
  onSave: (patch: { note: string; color: HighlightColor }) => void;
  onDelete: () => void;
}) {
  const [note, setNote] = useState(highlight.note);
  const [color, setColor] = useState(highlight.color);
  return (
    <div className="flex flex-col gap-4">
      <blockquote className={cn('kw-hl rounded-lg p-3 font-display', `kw-hl-${color}`)}>{highlight.text}</blockquote>
      <div role="radiogroup" aria-label="Colour" className="flex gap-2">
        {COLORS.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={color === c.value}
            aria-label={c.label}
            onClick={() => setColor(c.value)}
            className={cn('size-10 rounded-full border-2', color === c.value ? 'border-ink' : 'border-transparent')}
            style={{ backgroundColor: c.swatch }}
          />
        ))}
      </div>
      <Textarea label="Note" rows={4} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What stood out?" />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button variant="ghost" className="text-danger hover:text-danger" onClick={onDelete}>
          <Trash2 className="size-4" aria-hidden="true" /> Delete
        </Button>
        <Button onClick={() => onSave({ note, color })} loading={saving}>
          Save
        </Button>
      </div>
    </div>
  );
}
