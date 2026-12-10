import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Subtle fade-and-rise used when a page mounts (CSS; reduced-motion turns it off). */
export function PageTransition({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('kw-rise', className)}>{children}</div>;
}
