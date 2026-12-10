import { SmartImage } from '@/components/ui/SmartImage';
import { cn } from '@/lib/cn';
import type { Collection } from './types';

const DEFAULT_COLOR = '#c2410c';

/**
 * A collection's cover: its chosen image, or a mosaic of up to four recent images, tinted
 * with the collection colour. With no images it's a soft wash of that colour with the emoji.
 */
export function CollectionCover({
  collection,
  className,
  width = 480,
  eager,
}: {
  collection: Pick<Collection, 'coverImages' | 'color' | 'emoji'>;
  className?: string;
  /** Rendered width in CSS px, for picking image sizes. */
  width?: number;
  eager?: boolean;
}) {
  const color = collection.color ?? DEFAULT_COLOR;
  const images = collection.coverImages ?? [];
  const n = Math.min(images.length, 4);

  if (!n) {
    return (
      <div
        aria-hidden="true"
        className={cn('grid place-items-center overflow-hidden text-4xl', className)}
        style={{ background: `linear-gradient(135deg, ${color}33, ${color}14 60%, transparent), ${color}0d` }}
      >
        {collection.emoji}
      </div>
    );
  }

  // 1 fills; 2 side by side; 3 = one tall + two stacked; 4 = 2×2.
  const grid = n === 1 ? 'grid-cols-1' : n === 2 ? 'grid-cols-2' : 'grid-cols-2 grid-rows-2';
  return (
    <div aria-hidden="true" className={cn('relative grid gap-0.5 overflow-hidden', grid, className)} style={{ backgroundColor: `${color}22` }}>
      {images.slice(0, n).map((src, i) => (
        <div key={src + i} className={cn('relative min-h-0 overflow-hidden', n === 3 && i === 0 && 'row-span-2')}>
          <SmartImage
            src={src}
            width={n === 1 ? width : Math.round(width / 2)}
            height={Math.round(((n === 1 ? width : width / 2) * 9) / 16)}
            eager={eager}
            className="size-full object-cover"
          />
        </div>
      ))}
      {/* A thin colour band ties the photos to the collection's theme. */}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 h-1" style={{ backgroundColor: color }} />
    </div>
  );
}
