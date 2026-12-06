import { useId, type Ref, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  label: string;
  hideLabel?: boolean;
  size?: 'sm' | 'md';
  ref?: Ref<HTMLSelectElement>;
}

/** Native select (best on mobile: uses the OS picker) with Paper & Ink styling. */
export function Select({ label, hideLabel, size = 'md', id, className, children, ...props }: SelectProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={selectId} className={cn('text-sm font-medium', hideLabel && 'sr-only')}>
        {label}
      </label>
      <div className="relative">
        <select
          id={selectId}
          className={cn(
            'w-full appearance-none rounded-lg border border-line bg-surface pl-3 pr-9 text-ink',
            'focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40',
            size === 'sm' ? 'h-9 text-base sm:text-sm pointer-coarse:h-11' : 'h-11 text-base sm:text-sm',
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
