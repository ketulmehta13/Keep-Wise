import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { assetUrl } from '@/lib/format';
import { responsiveImage } from '@/lib/images';

const FETCH_CLOUD = import.meta.env.VITE_CLOUDINARY_FETCH === 'true' ? (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME ?? null) : null;

interface SmartImageProps {
  src: string | null | undefined;
  /** Width it's shown at, in CSS pixels: picks the 1x/2x sizes. */
  width: number;
  /** Intrinsic height for that width (reserves space; the box usually fixes the ratio too). */
  height: number;
  alt?: string;
  className?: string;
  /** Shown while there's no image, and if every source fails. */
  fallback?: ReactNode;
  /** Above-the-fold images: load at once. */
  eager?: boolean;
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
}

/**
 * Sized, lazy, async-decoded image with a 1x/2x srcset (Cloudinary-optimised when it can
 * be), fading in over its placeholder. If the optimised URL fails it retries the original,
 * then shows the fallback.
 */
export function SmartImage({ src, width, height, alt = '', className, fallback, eager, referrerPolicy = 'no-referrer' }: SmartImageProps) {
  const url = assetUrl(src);
  const [stage, setStage] = useState<'optimised' | 'original' | 'failed'>('optimised');
  const [loaded, setLoaded] = useState(false);
  // A new source starts over (adjusting state during render, not in an effect).
  const [shown, setShown] = useState(url);
  if (shown !== url) {
    setShown(url);
    setStage('optimised');
    setLoaded(false);
  }

  if (!url || stage === 'failed') return <>{fallback ?? null}</>;
  const source = responsiveImage(url, width, { fetchCloud: FETCH_CLOUD });
  const optimised = stage === 'optimised' && source.src !== source.original;

  return (
    <img
      src={optimised ? source.src : source.original}
      srcSet={optimised ? source.srcSet : undefined}
      width={width}
      height={height}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={eager ? 'high' : undefined}
      referrerPolicy={referrerPolicy}
      onLoad={() => setLoaded(true)}
      onError={() => {
        setLoaded(false);
        setStage(optimised ? 'original' : 'failed');
      }}
      className={cn('transition-opacity duration-300', loaded ? 'opacity-100' : 'opacity-0', className)}
    />
  );
}
