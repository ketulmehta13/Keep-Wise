/*
 * Responsive image URLs. Pure (no env access), so it's unit-tested; the <SmartImage>
 * component passes in the configured Cloudinary cloud name.
 *
 * - Our own Cloudinary uploads get f_auto (WebP/AVIF), q_auto and an exact width.
 * - External covers (article images, favicons) go through Cloudinary's "fetch" delivery
 *   only when enabled (VITE_CLOUDINARY_FETCH=true): new Cloudinary accounts restrict
 *   fetched URLs until you allow them. Otherwise they load directly, at the size given.
 */

const UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/;

/** Adds the transformation for `width` CSS pixels × `dpr` to a Cloudinary upload URL. */
export function cloudinaryUpload(url: string, width: number): string | null {
  const m = UPLOAD.exec(url);
  if (!m) return null;
  // Already transformed (e.g. a stored thumbnail URL): leave it.
  if (/^(?:[a-z]{1,3}_[^/,]+,?)+\//.test(m[2]!)) return url;
  return `${m[1]}f_auto,q_auto,c_limit,w_${Math.round(width)}/${m[2]}`;
}

/** Wraps an external http(s) image in Cloudinary's fetch delivery. */
export function cloudinaryFetch(url: string, width: number, cloud: string): string | null {
  if (!/^https?:\/\//i.test(url) || url.startsWith('https://res.cloudinary.com/')) return null;
  return `https://res.cloudinary.com/${encodeURIComponent(cloud)}/image/fetch/f_auto,q_auto,c_limit,w_${Math.round(width)}/${encodeURIComponent(url)}`;
}

export interface ImageSource {
  src: string;
  /** "… 1x, … 2x" when the image can be resized; undefined otherwise. */
  srcSet?: string;
  /** Plain URL to fall back to if the transformed one fails. */
  original: string;
}

/** The best URLs for showing `url` at `width` CSS pixels (1x and 2x screens). */
export function responsiveImage(url: string, width: number, opts: { fetchCloud?: string | null } = {}): ImageSource {
  const at = (w: number) => cloudinaryUpload(url, w) ?? (opts.fetchCloud ? cloudinaryFetch(url, w, opts.fetchCloud) : null);
  const one = at(width);
  const two = at(width * 2);
  if (!one || !two) return { src: url, original: url };
  return { src: one, srcSet: `${one} 1x, ${two} 2x`, original: url };
}
