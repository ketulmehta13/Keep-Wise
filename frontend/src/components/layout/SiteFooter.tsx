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
 * Footer content, kept compact: logo, name and tagline on the left, link columns on the
 * right, then a thin row with copyright, small links and "Back to top". On phones it stacks.
 * `SiteFooter` runs it edge to edge; Admin shows it in a rounded preview.
 */
export function FooterContentView({ footer }: { footer: FooterContent }) {
  const cols = footer.columns.filter((c) => c.title);
  return (
    <>
      <div className="flex flex-col gap-6 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-start md:gap-12">
        <div className="min-w-0 md:max-w-xs">
          <p className="flex items-center gap-2">
            <LogoMark className="h-7 shrink-0" />
            <span className="font-sans text-xl font-extrabold leading-none tracking-[-0.04em]">
              {BRAND.first}
              <span className="text-accent">{BRAND.second}</span>
            </span>
          </p>
          {footer.tagline && <p className="mt-2 text-sm text-ink-muted">{footer.tagline}</p>}
        </div>
        {cols.length > 0 && (
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-5 sm:flex sm:gap-x-16 md:justify-center">
            {cols.map((c, i) => (
              <div key={`${i}-${c.title}`} className="min-w-0">
                <h2 className="font-sans text-sm font-semibold">{c.title}</h2>
                <ul className="mt-2 flex flex-col gap-1.5 text-sm">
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

      <div className="mt-6 flex flex-col gap-2 border-t border-ink/15 pt-4 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <p>{fillYear(footer.copyright)}</p>
        {footer.links.length > 0 && (
          <ul className="flex flex-wrap gap-x-5 gap-y-1 sm:mr-auto">
            {footer.links.map((l, i) => (
              <li key={`${i}-${l.url}`}>
                <FooterLinkItem {...l} />
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={toTop} className="inline-flex items-center gap-1.5 self-start hover:text-ink sm:self-auto">
          Back to top <ArrowUp className="size-3.5" aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

/** The footer in a rounded panel, for the Admin preview. */
export function FooterView({ footer, className }: { footer: FooterContent; className?: string }) {
  return (
    <div className={cn('rounded-2xl bg-accent-soft px-5 py-6 text-ink sm:px-6', className)}>
      <FooterContentView footer={footer} />
    </div>
  );
}

/** Site footer, full width at the bottom of the page. Edited in Admin → Site content. */
export function SiteFooter() {
  const { footer } = useSiteContent();
  return (
    <footer className="mt-auto w-full bg-accent-soft pb-[env(safe-area-inset-bottom)] text-ink">
      <div className="mx-auto w-full max-w-[96rem] px-[max(1.25rem,env(safe-area-inset-left))] py-8 sm:px-8 lg:px-12 2xl:px-16">
        <FooterContentView footer={footer} />
      </div>
    </footer>
  );
}
