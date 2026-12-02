import { Link } from 'react-router';
import { Network } from 'lucide-react';
import { Skeleton } from '@/components/ui/Skeleton';
import { hostname } from '@/lib/format';
import { TypeIcon } from '@/features/items/components/TypeIcon';
import { useRelated } from './api';

/** "Related in your library", by meaning (falls back to shared tags without embeddings). */
export function RelatedItems({ itemId, ready }: { itemId: string; ready: boolean }) {
  const { data: items, isPending } = useRelated(itemId, ready);
  if (!ready || (!isPending && !items?.length)) return null;

  return (
    <section aria-labelledby="related-heading" className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <h2 id="related-heading" className="mb-3 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-ink-muted">
        <Network className="size-4" aria-hidden="true" /> Related
      </h2>
      {isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : (
        <ul className="flex flex-col gap-1">
          {items!.map((item) => (
            <li key={item.id}>
              <Link to={`/app/items/${item.id}`} className="-mx-2 flex min-h-11 items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-sunken">
                <TypeIcon type={item.type} className="size-4 shrink-0 text-ink-muted" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{item.title || 'Untitled'}</span>
                  {item.url && <span className="block truncate text-xs text-ink-muted">{hostname(item.url)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
