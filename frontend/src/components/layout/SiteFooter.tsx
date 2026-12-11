import { Link } from 'react-router';
import { ArrowUp } from 'lucide-react';
import { cn } from '@/lib/cn';
import { BRAND, LogoMark } from './Logo';
import { fillYear, isInternalUrl, type FooterContent } from '@/lib/siteContent';
import { useSiteContent } from '@/features/siteContent/api';

function FooterLinkItem({ label, url }: { label: string; url: string }) {
  const cls = 'text-ink/80 underline-offset-4 transition-colors hover:text-ink hover:underline';
  if (isInternalUrl(url))
    return (
      <Link to={url} className={cls}>
        {label}
      </Link>
    );
  const external = url.startsWith('https:');
  return (
    <a href={url} className={cls} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {label}
    </a>
  );
}

const toTop = () => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

/**
 * The footer panel: big brand mark on the left; wordmark, tagline and link columns on the
 * right; copyright, small links and "Back to top" along the bottom. Admin uses it as a preview.
 */
export function FooterView({ footer, className }: { footer: FooterContent; className?: string }) {
  const cols = footer.columns.filter((c) => c.title);
  return (
    <div className={cn('rounded-3xl bg-accent-soft px-6 py-10 text-ink sm:px-10 sm:py-12', className)}>
      <div className="grid items-start gap-10 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="hidden md:block">
          <LogoMark className="h-40 lg:h-48" />
        </div>
        <div>
          <div className="flex items-center gap-3">
            <LogoMark className="h-10 md:hidden" />
            <p className="font-sans text-4xl font-extrabold leading-none tracking-[-0.04em] sm:text-5xl">
              {BRAND.first}
              <span className="text-accent">{BRAND.second}</span>
            </p>
          </div>
          {footer.tagline && <p className="mt-3 text-ink-muted">{footer.tagline}</p>}
          {cols.length > 0 && (
            <nav aria-label="Footer" className={cn('mt-8 grid grid-cols-2 gap-x-6 gap-y-8', cols.length >= 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3')}>
              {cols.map((c, i) => (
                <div key={`${i}-${c.title}`}>
                  <h2 className="font-sans text-lg font-medium">{c.title}</h2>
                  <ul className="mt-3 flex flex-col gap-2 text-sm">
                    {c.links.map((l, j) => (
                      <li key={`${j}-${l.url}`}>
                        <FooterLinkItem {...l} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          )}
        </div>
      </div>

      <div className="mt-10 flex flex-col gap-4 border-t border-ink/20 pt-6 text-sm sm:flex-row sm:items-center sm:justify-between">
        {footer.copyright && <p>{fillYear(footer.copyright)}</p>}
        {footer.links.length > 0 && (
          <ul className="flex flex-wrap gap-x-6 gap-y-1">
            {footer.links.map((l, i) => (
              <li key={`${i}-${l.url}`}>
                <FooterLinkItem {...l} />
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={toTop} className="inline-flex items-center gap-2 self-start text-ink/80 hover:text-ink sm:self-auto">
          Back to top
          <span className="grid size-6 place-items-center rounded border border-ink/50" aria-hidden="true">
            <ArrowUp className="size-3.5" />
          </span>
        </button>
      </div>
    </div>
  );
}

/** Site footer, edited by admins in Admin → Site content. */
export function SiteFooter() {
  const { footer } = useSiteContent();
  return (
    <footer className="mx-auto max-w-6xl px-4 pb-8 sm:px-8">
      <FooterView footer={footer} />
    </footer>
  );
}
