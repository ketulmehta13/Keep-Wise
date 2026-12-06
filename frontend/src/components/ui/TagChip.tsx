import { Link } from 'react-router';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

const base = 'inline-flex max-w-full items-center gap-1 rounded-full bg-sunken px-2.5 py-0.5 text-xs font-medium text-ink-muted pointer-coarse:min-h-8 pointer-coarse:px-3';

/** Tag pill. With `to` it links to the tag filter; with `onRemove` it shows a remove button. */
export function TagChip({ name, to, onRemove, className }: { name: string; to?: string; onRemove?: () => void; className?: string }) {
  const label = <span className="truncate">#{name}</span>;
  if (to) {
    return (
      <Link to={to} className={cn(base, 'hover:bg-accent-soft hover:text-accent', className)}>
        {label}
      </Link>
    );
  }
  return (
    <span className={cn(base, onRemove && 'pr-1', className)}>
      {label}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="relative grid size-5 place-items-center rounded-full hover:bg-line hover:text-ink before:absolute before:-inset-3 pointer-coarse:before:content-['']"
          aria-label={`Remove tag ${name}`}
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
