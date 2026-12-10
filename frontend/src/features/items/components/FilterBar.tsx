import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Select } from '@/components/ui/Select';

const TYPES: Array<[string, string]> = [
  ['', 'All'],
  ['link', 'Links'],
  ['note', 'Notes'],
  ['image', 'Images'],
  ['pdf', 'PDFs'],
  ['youtube', 'Videos'],
];

interface FilterBarProps {
  params: URLSearchParams;
  setParam: (key: string, value: string | null) => void;
  /** Shown at the end of the row (layout and Select buttons). */
  actions?: ReactNode;
}

/** Type chips scroll sideways on phones; selects use the native OS picker. */
export function FilterBar({ params, setParam, actions }: FilterBarProps) {
  const type = params.get('type') ?? '';

  return (
    <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
      <div
        role="group"
        aria-label="Filter by type"
        className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {TYPES.map(([value, label]) => {
          const active = type === value;
          return (
            <button
              key={value || 'all'}
              type="button"
              aria-pressed={active}
              onClick={() => setParam('type', value || null)}
              className={cn(
                'h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors pointer-coarse:h-11',
                active ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-ink-muted hover:text-ink',
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center xl:ml-auto xl:flex-nowrap">
        <Select
          label="Read status"
          hideLabel
          size="sm"
          value={params.get('read') ?? ''}
          onChange={(e) => setParam('read', e.target.value || null)}
          className="sm:w-36"
        >
          <option value="">Read & unread</option>
          <option value="unread">Unread</option>
          <option value="read">Read</option>
        </Select>
        <Select
          label="Saved"
          hideLabel
          size="sm"
          value={params.get('days') ?? ''}
          onChange={(e) => setParam('days', e.target.value || null)}
          className="sm:w-32"
        >
          <option value="">Any time</option>
          <option value="7">Past week</option>
          <option value="30">Past month</option>
          <option value="365">Past year</option>
        </Select>
        <Select
          label="Sort"
          hideLabel
          size="sm"
          value={params.get('sort') ?? ''}
          onChange={(e) => setParam('sort', e.target.value || null)}
          className="sm:w-36"
        >
          <option value="">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="title">Title A–Z</option>
          <option value="shortest">Shortest read</option>
        </Select>
        {actions && <div className="flex justify-end sm:ml-auto xl:ml-0">{actions}</div>}
      </div>
    </div>
  );
}
