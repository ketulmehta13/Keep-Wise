import { useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import { useNavigate } from 'react-router';
import { Lock, LockOpen, Paperclip } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { CollectionSelect } from '@/features/collections/CollectionSelect';
import { useCreateItem, useUploadItem } from '../hooks';
import { detectInputType, UPLOAD_TYPES, validateUpload } from '../detect';
import { TYPE_LABELS, type Item } from '../types';
import { TypeIcon } from './TypeIcon';

const isTouch = () => window.matchMedia('(pointer: coarse)').matches;

interface QuickAddProps {
  /** When set, saves go into this collection and the picker is hidden. */
  collectionId?: string;
  /** Pre-selects a collection in the picker (still changeable). */
  defaultCollectionId?: string | null;
  /** Called after a successful save (the Save dialog closes itself). */
  onSaved?: () => void;
  autoFocus?: boolean;
  /** Starting height of the text box in lines (the dialog uses more room). */
  minRows?: number;
}

/**
 * One box for everything: paste a URL (link / YouTube), type a note, paste a
 * screenshot, drop a file or attach one. Also shown in the Save dialog ("n" anywhere).
 */
export function QuickAdd({ collectionId: fixedCollection, defaultCollectionId = null, onSaved, autoFocus, minRows = 1 }: QuickAddProps) {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [pickedCollection, setPickedCollection] = useState<string | null>(defaultCollectionId);
  const [dragging, setDragging] = useState(false);
  const [makePrivate, setMakePrivate] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const create = useCreateItem();
  const upload = useUploadItem();

  const collectionId = fixedCollection ?? pickedCollection;
  const detected = detectInputType(text);
  const busy = create.isPending || upload.isPending;
  // Only notes can be private; private notes never join a collection.
  const privateNote = makePrivate && detected === 'note' && !fixedCollection;

  // Unique per instance: the Save dialog and the library page can both show a quick-add box.
  const inputId = useId();

  // In the Save dialog: focus the box once the dialog has opened (showModal moves focus itself).
  useEffect(() => {
    if (!autoFocus) return;
    const frame = requestAnimationFrame(() => textRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [autoFocus]);

  // Grow with content up to ~6 lines; scroll only beyond that (no stray scrollbar when short).
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = 'auto';
    // Not laid out yet (e.g. a dialog still opening): keep the CSS min-height instead of 0.
    if (!el.scrollHeight) return;
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
    el.style.overflowY = el.scrollHeight > 240 ? 'auto' : 'hidden';
  }, [text]);

  const saved = (item: Item) => {
    onSaved?.();
    toast.success(`Saved ${TYPE_LABELS[item.type].toLowerCase()}`, {
      action: { label: 'Open', onClick: () => navigate(`/app/items/${item.id}`) },
    });
  };

  const save = () => {
    const input = text.trim();
    if (!input || busy) return;
    create.mutate(
      privateNote ? { input, isPrivate: true } : { input, collectionId },
      {
        onSuccess: ({ item, duplicateOf }) => {
          setText('');
          if (duplicateOf) {
            onSaved?.();
            toast.warning('You’ve saved this link before', {
              description: duplicateOf.title,
              action: { label: 'Open earlier', onClick: () => navigate(`/app/items/${duplicateOf.id}`) },
            });
          } else saved(item);
        },
        onError: (err) => toast.error(err.message),
      },
    );
  };

  const uploadFile = (file: File) => {
    const problem = validateUpload(file);
    if (problem) {
      toast.error(problem);
      return;
    }
    upload.mutate({ file, collectionId }, { onSuccess: saved, onError: (err) => toast.error(err.message) });
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const file = e.clipboardData.files[0];
    if (file) {
      e.preventDefault();
      uploadFile(file);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) return uploadFile(file);
    const dropped = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (dropped) setText(dropped.trim());
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      aria-label="Quick add"
    >
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={onDrop}
        className={cn(
          '@container relative rounded-2xl border bg-surface shadow-sm transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/30',
          dragging ? 'border-accent ring-2 ring-accent/30' : 'border-line',
        )}
      >
        <label htmlFor={inputId} className="sr-only">
          Save a link, note, image or PDF
        </label>
        <textarea
          id={inputId}
          ref={textRef}
          rows={minRows}
          // Never shorter than minRows lines (1.625rem each, plus the top/bottom padding).
          style={{ minHeight: `calc(${minRows} * 1.625rem + 1.125rem)` }}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={onPaste}
          onKeyDown={(e) => {
            // Desktop: Enter saves, Shift+Enter is a new line. Touch keyboards keep Enter for new lines.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !isTouch()) {
              e.preventDefault();
              save();
            }
          }}
          placeholder="Paste a link, jot a note, or drop a screenshot or PDF…"
          className="block max-h-60 w-full resize-none bg-transparent px-4 pb-1 pt-3.5 text-base leading-relaxed text-ink outline-none placeholder:text-ink-faint"
        />
        <div className="flex flex-wrap items-center gap-2 px-2 pb-2 sm:px-3">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="grid size-10 place-items-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink pointer-coarse:size-11"
            aria-label="Attach an image or PDF"
            title="Attach an image or PDF"
          >
            <Paperclip className="size-5" aria-hidden="true" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept={UPLOAD_TYPES.join(',')}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) uploadFile(file);
              e.target.value = '';
            }}
          />
          <span aria-live="polite" className="contents">
            {detected && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
                <TypeIcon type={detected} />
                {TYPE_LABELS[detected]}
              </span>
            )}
          </span>
          {detected === 'note' && fixedCollection === undefined && (
            <button
              type="button"
              aria-pressed={makePrivate}
              onClick={() => setMakePrivate((v) => !v)}
              title={makePrivate ? 'Private: encrypted, only you, never sent to AI' : 'Make this note private'}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium pointer-coarse:h-11',
                makePrivate ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink-muted hover:bg-sunken hover:text-ink',
              )}
            >
              {makePrivate ? <Lock className="size-3.5" aria-hidden="true" /> : <LockOpen className="size-3.5" aria-hidden="true" />}
              Private
            </button>
          )}
          {fixedCollection === undefined && !privateNote && (
            <CollectionSelect
              hideLabel
              label="Save to collection"
              size="sm"
              value={pickedCollection}
              onChange={setPickedCollection}
              className="w-40 sm:w-48"
            />
          )}
          <span className="ml-auto hidden text-xs text-ink-muted @3xl:inline">Enter to save · Shift+Enter for a new line</span>
          <Button type="submit" size="sm" loading={busy} disabled={!text.trim() && !busy} className="ml-auto h-10 px-5 @3xl:ml-0">
            Save
          </Button>
        </div>
        {dragging && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-accent-soft/90 text-sm font-medium text-accent">
            Drop to save
          </div>
        )}
      </div>
    </form>
  );
}
