import { FileText, Image as ImageIcon, Link2, PlayCircle, StickyNote, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { ItemType } from '../types';

const ICONS: Record<ItemType, LucideIcon> = {
  link: Link2,
  note: StickyNote,
  image: ImageIcon,
  pdf: FileText,
  youtube: PlayCircle,
};

export function TypeIcon({ type, className }: { type: ItemType; className?: string }) {
  const Icon = ICONS[type];
  return <Icon className={cn('size-3.5 shrink-0', className)} aria-hidden="true" />;
}
