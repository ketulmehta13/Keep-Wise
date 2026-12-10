import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { SmartImage } from '@/components/ui/SmartImage';
import { useItems } from '@/features/items/hooks';
import type { Item } from '@/features/items/types';
import { useCreateCollection, useUpdateCollection } from './hooks';
import type { Collection } from './types';

const COLORS = ['#c2410c', '#b45309', '#15803d', '#0f766e', '#2563eb', '#7c3aed', '#be185d', '#57534e'];

const schema = z.object({
  name: z.string().trim().min(1, 'Give it a name').max(80),
  emoji: z.string().trim().max(16).optional(),
  description: z.string().trim().max(500).optional(),
  color: z.string().nullable(),
});
type Values = z.infer<typeof schema>;

interface CollectionDialogProps {
  open: boolean;
  onClose: () => void;
  /** Edit this collection; omit to create a new one. */
  collection?: Collection;
  onSaved?: (collection: Collection) => void;
}

export function CollectionDialog({ open, onClose, collection, onSaved }: CollectionDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={collection ? 'Edit collection' : 'New collection'}
      description={collection ? undefined : 'Group related saves — a project, a trip, a reading list.'}
    >
      <CollectionForm collection={collection} onClose={onClose} onSaved={onSaved} />
    </Dialog>
  );
}

function CollectionForm({ collection, onClose, onSaved }: Omit<CollectionDialogProps, 'open'>) {
  const create = useCreateCollection();
  const update = useUpdateCollection();
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: collection?.name ?? '',
      emoji: collection?.emoji ?? '',
      description: collection?.description ?? '',
      color: collection?.color ?? COLORS[0]!,
    },
  });
  const color = useWatch({ control, name: 'color' });
  const [coverItemId, setCoverItemId] = useState<string | null>(collection?.coverItemId ?? null);

  const onSubmit = handleSubmit((values) => {
    const body = { ...values, emoji: values.emoji || null };
    // Covers are picked from items already in the collection, so only when editing.
    const done = (saved: Collection) => {
      toast.success(collection ? 'Collection updated' : `Created “${saved.name}”`);
      onSaved?.(saved);
      onClose();
    };
    const fail = (err: Error) => toast.error(err.message);
    if (collection) update.mutate({ id: collection.id, body: { ...body, coverItemId } }, { onSuccess: done, onError: fail });
    else create.mutate(body, { onSuccess: done, onError: fail });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="grid grid-cols-[5rem_1fr] gap-3">
        <Input label="Emoji" maxLength={8} placeholder="📚" className="text-center" {...register('emoji')} />
        <Input label="Name" autoFocus error={errors.name?.message} {...register('name')} />
      </div>
      <Textarea label="Description" hint="Optional" rows={2} className="min-h-0" {...register('description')} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Colour</legend>
        <div className="flex flex-wrap gap-2">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setValue('color', c)}
              aria-label={`Colour ${c}`}
              aria-pressed={color === c}
              className={cn(
                'grid size-10 place-items-center rounded-full pointer-coarse:size-11 ring-offset-2 ring-offset-surface transition',
                color === c && 'ring-2 ring-ink',
              )}
              style={{ backgroundColor: c }}
            >
              {color === c && <Check className="size-4 text-white" aria-hidden="true" />}
            </button>
          ))}
        </div>
      </fieldset>
      {collection && <CoverPicker collectionId={collection.id} value={coverItemId} onChange={setCoverItemId} />}
      <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">
          Cancel
        </Button>
        <Button type="submit" loading={create.isPending || update.isPending} className="w-full sm:w-auto">
          {collection ? 'Save' : 'Create collection'}
        </Button>
      </div>
    </form>
  );
}

const imageOf = (item: Item) => (item.isPrivate ? null : item.type === 'image' ? item.file?.url : item.meta.coverImage) ?? null;

/** Cover: automatic (newest images) or one of this collection's images. */
function CoverPicker({ collectionId, value, onChange }: { collectionId: string; value: string | null; onChange: (id: string | null) => void }) {
  const { data } = useItems({ collectionId });
  const withImages = (data?.pages.flatMap((p) => p.items) ?? []).filter((i) => imageOf(i)).slice(0, 11);
  if (!withImages.length && !value) return null;
  const tile = (selected: boolean) =>
    cn(
      'relative grid aspect-[4/3] place-items-center overflow-hidden rounded-lg border border-line bg-sunken text-ink-muted ring-offset-2 ring-offset-surface transition',
      selected && 'ring-2 ring-accent',
    );
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Cover</legend>
      <div className="grid grid-cols-4 gap-2">
        <button type="button" onClick={() => onChange(null)} aria-pressed={value === null} className={tile(value === null)}>
          <span className="flex flex-col items-center gap-0.5 text-[11px] font-medium">
            <Sparkles className="size-4" aria-hidden="true" /> Automatic
          </span>
        </button>
        {withImages.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            aria-pressed={value === item.id}
            aria-label={`Use “${item.title || 'Untitled'}” as the cover`}
            className={tile(value === item.id)}
          >
            <SmartImage src={imageOf(item)} width={120} height={90} className="size-full object-cover" />
            {value === item.id && (
              <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-accent text-on-accent">
                <Check className="size-3" aria-hidden="true" />
              </span>
            )}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
