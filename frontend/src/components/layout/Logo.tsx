import { cn } from '@/lib/cn';

/*
 * KeepWise brand mark: a bookmark ribbon with a four-point "insight" sparkle.
 * Geometry is drawn on a 168×212 grid; the sparkle is centred at (84, 78).
 */
const BOOKMARK_PATH = 'M0 20a20 20 0 0 1 20-20h128a20 20 0 0 1 20 20v192l-84-52-84 52z';
const SPARKLE_PATH = 'M84 35c3 25 18 40 43 43-25 3-40 18-43 43-3-25-18-40-43-43 25-3 40-18 43-43z';

export const BRAND = { first: 'Keep', second: 'Wise', tagline: 'Save anything. Find it by meaning.' } as const;

/** Bookmark + sparkle, in brand colours. Used beside the wordmark. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 168 212" className={cn('h-8 w-auto', className)} aria-hidden="true">
      <path d={BOOKMARK_PATH} className="fill-accent" />
      <path d={SPARKLE_PATH} className="fill-paper" />
    </svg>
  );
}

/** Rounded-square app icon (favicon / compact spaces). */
export function AppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('size-8', className)} aria-hidden="true">
      <rect width="64" height="64" rx="16" className="fill-accent" />
      <g transform="translate(19 15.5) scale(0.155)">
        <path d={BOOKMARK_PATH} className="fill-paper" />
        <path d={SPARKLE_PATH} className="fill-accent" />
      </g>
    </svg>
  );
}

/** Full lockup: mark + two-tone wordmark. */
export function Logo({ className, size = 'md' }: { className?: string; size?: 'md' | 'lg' }) {
  return (
    <span className={cn('inline-flex items-center', size === 'lg' ? 'gap-4' : 'gap-2.5', className)}>
      <LogoMark className={size === 'lg' ? 'h-14' : 'h-7'} />
      <span
        className={cn(
          'font-sans font-extrabold leading-none tracking-[-0.04em] text-ink',
          size === 'lg' ? 'text-5xl' : 'text-[1.4rem]',
        )}
      >
        {BRAND.first}
        <span className="text-accent">{BRAND.second}</span>
      </span>
    </span>
  );
}
