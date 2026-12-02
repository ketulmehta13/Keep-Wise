import { FolderInput, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { useCollections } from '@/features/collections/hooks';
import { itemKeys } from '@/features/items/hooks';
import type { Item } from '@/features/items/types';
import { useAnswerSuggestion } from './api';

/** Claude-free smart filing: "This looks like it belongs in <collection>". */
export function SuggestionBanner({ item }: { item: Item }) {
  const { data: collections = [] } = useCollections();
  const answer = useAnswerSuggestion();
  const qc = useQueryClient();
  const target = item.aiSuggestion && collections.find((c) => c.id === item.aiSuggestion!.collectionId);
  if (!target) return null;

  const respond = (accept: boolean) =>
    answer.mutate(
      { id: item.id, accept },
      {
        onSuccess: (updated) => {
          qc.setQueryData(itemKeys.detail(item.id), updated);
          if (accept) toast.success(`Moved to ${target.name}`);
        },
        onError: (err) => toast.error(err.message),
      },
    );

  return (
    <div role="status" className="flex flex-col gap-3 rounded-2xl border border-accent/40 bg-accent-soft p-4 sm:flex-row sm:items-center">
      <p className="flex flex-1 items-start gap-2 text-sm">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
        <span>
          This looks like it belongs in{' '}
          <strong className="font-semibold">
            {target.emoji ? `${target.emoji} ` : ''}
            {target.name}
          </strong>
          .
        </span>
      </p>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" className="h-10" loading={answer.isPending && answer.variables?.accept} onClick={() => respond(true)}>
          <FolderInput className="size-4" aria-hidden="true" /> Move it
        </Button>
        <Button size="sm" variant="ghost" className="h-10" disabled={answer.isPending} onClick={() => respond(false)}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}
