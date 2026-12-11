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
 * Footer content: big brand mark on the left; wordmark, tagline and link columns on the
 * right; copyright, small links and "Back to top" along the bottom. Sized for phones up to
 * large monitors. `SiteFooter` runs it edge to edge; Admin shows it in a rounded preview.
 */
export function FooterContentView({ footer }: { footer: FooterContent }) {
  const cols = footer.columns.filter((c) => c.title);
  return (
    <>
      <div className="grid items-start gap-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-10">
        <div className="hidden md:block">
          <LogoMark className="h-36 lg:h-44 2xl:h-56" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <LogoMark className="h-10 shrink-0 md:hidden" />
            <p className="font-sans text-4xl font-extrabold leading-none tracking-[-0.04em] sm:text-5xl 2xl:text-6xl">
              {BRAND.first}
              <span className="text-accent">{BRAND.second}</span>
            </p>
          </div>
          {footer.tagline && <p className="mt-3 max-w-xl text-ink-muted 2xl:text-lg">{footer.tagline}</p>}
          {cols.length > 0 && (
            <nav aria-label="Footer" className={cn('mt-8 grid grid-cols-2 gap-x-6 gap-y-8 lg:mt-10', cols.length >= 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3')}>
              {cols.map((c, i) => (
                <div key={`${i}-${c.title}`} className="min-w-0">
                  <h2 className="font-sans text-lg font-medium 2xl:text-xl">{c.title}</h2>
                  <ul className="mt-3 flex flex-col gap-2.5 text-sm 2xl:text-base">
                    {c.links.map((l, j) => (
                      <li key={`${j}-${l.url}`} className="break-words">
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

      <div className="mt-10 grid gap-4 border-t border-ink/20 pt-6 text-sm sm:grid-cols-[1fr_auto_1fr] sm:items-center lg:mt-14 2xl:text-base">
        <p>{fillYear(footer.copyright)}</p>
        {footer.links.length > 0 ? (
          <ul className="flex flex-wrap gap-x-6 gap-y-1 sm:justify-center">
            {footer.links.map((l, i) => (
              <li key={`${i}-${l.url}`}>
                <FooterLinkItem {...l} />
              </li>
            ))}
          </ul>
        ) : (
          <span className="hidden sm:block" />
        )}
        <button type="button" onClick={toTop} className="inline-flex items-center gap-2 justify-self-start text-ink/80 hover:text-ink sm:justify-self-end">
          Back to top
          <span className="grid size-6 place-items-center rounded border border-ink/50" aria-hidden="true">
            <ArrowUp className="size-3.5" />
          </span>
        </button>
      </div>
    </>
  );
}

/** The footer in a rounded panel, for the Admin preview. */
export function FooterView({ footer, className }: { footer: FooterContent; className?: string }) {
  return (
    <div className={cn('rounded-2xl bg-accent-soft px-5 py-8 text-ink sm:px-8', className)}>
      <FooterContentView footer={footer} />
    </div>
  );
}

/** Site footer, full width at the bottom of the page. Edited in Admin → Site content. */
export function SiteFooter() {
  const { footer } = useSiteContent();
  return (
    <footer className="mt-auto w-full bg-accent-soft pb-[env(safe-area-inset-bottom)] text-ink">
      <div className="mx-auto w-full max-w-[96rem] px-[max(1.25rem,env(safe-area-inset-left))] py-12 sm:px-8 lg:px-12 lg:py-16 2xl:px-16">
        <FooterContentView footer={footer} />
      </div>
    </footer>
  );
}
