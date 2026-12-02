import { useState } from 'react';
import { useNavigate } from 'react-router';
import { FolderPlus, Wand2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { createCollection } from '@/features/collections/api';
import { bulkItems } from '@/features/items/api';
import { invalidateLibrary } from '@/features/items/hooks';
import { discoverKeys, useCollectionSuggestions, type CollectionSuggestion } from './api';

const HIDDEN_KEY = 'kw.hiddenCollectionSuggestions';

function readHidden(): string[] {
  try {
    return JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

/** "Smart collections": clusters of related unfiled items, one click to turn into a collection. */
export function CollectionSuggestions() {
  const { data = [] } = useCollectionSuggestions();
  const [hidden, setHidden] = useState(readHidden);
  const visible = data.filter((s) => !hidden.includes(s.name));
  if (!visible.length) return null;

  const hide = (name: string) => {
    const next = [...hidden, name];
    setHidden(next);
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify(next.slice(-50)));
    } catch {
      /* private mode: hide for this session only */
    }
  };

  return (
    <section aria-labelledby="smart-collections-heading" className="mb-6 rounded-2xl border border-dashed border-accent/40 bg-accent-soft/40 p-4 sm:p-5">
      <h2 id="smart-collections-heading" className="mb-3 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-accent">
        <Wand2 className="size-4" aria-hidden="true" /> Suggested collections
      </h2>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((s) => (
          <SuggestionRow key={s.name} suggestion={s} onHide={() => hide(s.name)} />
        ))}
      </ul>
    </section>
  );
}

function SuggestionRow({ suggestion, onHide }: { suggestion: CollectionSuggestion; onHide: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      const collection = await createCollection({ name: suggestion.name });
      await bulkItems({ action: 'move', ids: suggestion.itemIds, collectionId: collection.id });
      await Promise.all([invalidateLibrary(qc), qc.invalidateQueries({ queryKey: discoverKeys.all })]);
      toast.success(`Created “${collection.name}” with ${suggestion.itemIds.length} items`);
      navigate(`/app/collections/${collection.id}`);
    } catch (err) {
      toast.error((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{suggestion.name}</p>
          <p className="text-xs text-ink-muted">{suggestion.itemIds.length} related items</p>
        </div>
        <button
          type="button"
          onClick={onHide}
          aria-label={`Hide suggestion ${suggestion.name}`}
          className="-m-1 grid size-9 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <ul className="flex flex-col gap-1 text-sm text-ink-muted">
        {suggestion.titles.map((t) => (
          <li key={t} className="truncate">
            · {t}
          </li>
        ))}
      </ul>
      <Button size="sm" variant="secondary" className="h-10 self-start" loading={busy} onClick={create}>
        <FolderPlus className="size-4" aria-hidden="true" /> Create collection
      </Button>
    </li>
  );
}
