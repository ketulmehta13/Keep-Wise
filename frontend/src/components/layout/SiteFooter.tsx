import { Link } from 'react-router';
import { fillYear, isInternalUrl, type FooterContent } from '@/lib/siteContent';
import { useSiteContent } from '@/features/siteContent/api';

function FooterLinkItem({ label, url }: { label: string; url: string }) {
  const cls = 'hover:text-ink hover:underline';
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

/** The footer as given; the admin editor uses this for its preview. */
export function FooterView({ footer }: { footer: FooterContent }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center text-sm text-ink-muted">
      {footer.tagline && <p className="text-ink">{footer.tagline}</p>}
      {footer.links.length > 0 && (
        <nav aria-label="Footer">
          <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1">
            {footer.links.map((l, i) => (
              <li key={`${i}-${l.url}`}>
                <FooterLinkItem {...l} />
              </li>
            ))}
          </ul>
        </nav>
      )}
      {footer.copyright && <p className="text-xs text-ink-faint">{fillYear(footer.copyright)}</p>}
    </div>
  );
}

/** Site footer, edited by admins in Admin → Site content. */
export function SiteFooter() {
  const { footer } = useSiteContent();
  return (
    <footer className="border-t border-line px-4 py-8">
      <FooterView footer={footer} />
    </footer>
  );
}
