import { cn } from '@/lib/cn';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('size-8', className)} aria-hidden="true">
      <rect width="64" height="64" rx="14" className="fill-accent" />
      <path
        d="M20 14h24a2 2 0 0 1 2 2v34.5a1.5 1.5 0 0 1-2.4 1.2L32 43l-11.6 8.7A1.5 1.5 0 0 1 18 50.5V16a2 2 0 0 1 2-2z"
        className="fill-paper"
      />
      <path d="M26 24h12M26 31h8" className="stroke-accent" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="font-display text-xl font-semibold tracking-tight text-ink">KeepWise</span>
    </span>
  );
}
