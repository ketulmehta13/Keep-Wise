import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { FileText, Image as ImageIcon, Link2, Share2, StickyNote } from 'lucide-react';
import { toast } from 'sonner';
import { PageTransition } from '@/components/layout/PageTransition';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { Textarea } from '@/components/ui/Textarea';
import { clearSharedFile, readSharedFile } from '@/lib/pwa';
import { formatBytes, hostname } from '@/lib/format';
import { CollectionSelect } from '@/features/collections/CollectionSelect';
import { useCreateItem, useUploadItem } from '@/features/items/hooks';
import { validateUpload } from '@/features/items/detect';
import type { Item } from '@/features/items/types';

const URL_RE = /https?:\/\/[^\s<>"']+/i;

/**
 * Landing screen for the PWA share target: Android / desktop "Share → KeepWise"
 * opens here with the shared link, text or file, ready to save in one tap.
 */
export default function SharePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const create = useCreateItem();
  const upload = useUploadItem();
  const expectsFile = params.get('file') === '1';
  const [file, setFile] = useState<File | null>(null);
  const [loadingFile, setLoadingFile] = useState(expectsFile);
  const loaded = useRef(false);

  const sharedTitle = params.get('title') ?? '';
  const sharedText = params.get('text') ?? '';
  // Many apps put the link inside `text` rather than `url`.
  const link = params.get('url') || sharedText.match(URL_RE)?.[0] || '';
  const extra = link ? sharedText.replace(link, '').trim() : '';

  const [title, setTitle] = useState(link ? sharedTitle : '');
  const [note, setNote] = useState(extra && extra !== sharedTitle ? extra : '');
  const [body, setBody] = useState(link ? '' : [sharedTitle, sharedText].filter(Boolean).join('\n'));
  const [collectionId, setCollectionId] = useState<string | null>(null);

  useEffect(() => {
    if (!expectsFile || loaded.current) return;
    loaded.current = true;
    readSharedFile()
      .then(setFile)
      .catch(() => setFile(null))
      .finally(() => setLoadingFile(false));
  }, [expectsFile]);

  const kind = file ? 'file' : link ? 'link' : body.trim() ? 'note' : null;
  const busy = create.isPending || upload.isPending;

  const done = (item: Item, duplicateOf?: { id: string; title: string } | null) => {
    void clearSharedFile();
    if (duplicateOf) toast.warning('You’ve saved this link before', { description: duplicateOf.title });
    else toast.success('Saved to KeepWise');
    navigate(`/app/items/${item.id}`, { replace: true });
  };
  const fail = (err: Error) => toast.error(err.message);

  const save = () => {
    if (busy) return;
    if (file) {
      const problem = validateUpload(file);
      if (problem) {
        toast.error(problem);
        return;
      }
      upload.mutate({ file, title: title.trim() || undefined, collectionId, source: 'share' }, { onSuccess: (item) => done(item), onError: fail });
    } else if (link) {
      create.mutate(
        { input: link, title: title.trim() || undefined, note: note.trim() || undefined, collectionId, source: 'share' },
        { onSuccess: (r) => done(r.item, r.duplicateOf), onError: fail },
      );
    } else if (body.trim()) {
      create.mutate({ input: body.trim(), collectionId, source: 'share' }, { onSuccess: (r) => done(r.item), onError: fail });
    }
  };

  if (loadingFile) {
    return (
      <div className="grid place-items-center py-24" aria-busy="true">
        <Spinner className="size-6" />
      </div>
    );
  }

  if (!kind) {
    return (
      <EmptyState
        icon={Share2}
        title={params.get('error') ? 'That share didn’t come through' : 'Nothing was shared'}
        description="Use your device’s Share menu and pick KeepWise to save links, text, screenshots or PDFs here."
        action={<Button onClick={() => navigate('/app')}>Go to library</Button>}
      />
    );
  }

  const Icon = kind === 'file' ? (file?.type.startsWith('image/') ? ImageIcon : FileText) : kind === 'link' ? Link2 : StickyNote;

  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <h1 className="mb-6 text-3xl font-semibold">Save to KeepWise</h1>
        <form
          className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-4 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="flex items-center gap-3 rounded-xl bg-sunken p-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium">{file ? file.name : link ? hostname(link) : 'Note'}</p>
              <p className="truncate text-xs text-ink-muted">{file ? formatBytes(file.size) : link || `${body.length} characters`}</p>
            </div>
          </div>

          {kind !== 'note' && <Input label="Title (optional)" value={title} maxLength={500} onChange={(e) => setTitle(e.target.value)} />}
          {kind === 'link' && <Textarea label="Note (optional)" value={note} rows={3} maxLength={20_000} onChange={(e) => setNote(e.target.value)} />}
          {kind === 'note' && <Textarea label="Note" value={body} rows={6} maxLength={50_000} onChange={(e) => setBody(e.target.value)} />}
          <CollectionSelect value={collectionId} onChange={setCollectionId} />

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                void clearSharedFile();
                navigate('/app', { replace: true });
              }}
            >
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save
            </Button>
          </div>
        </form>
      </div>
    </PageTransition>
  );
}
