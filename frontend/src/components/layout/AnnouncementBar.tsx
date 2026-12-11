import { useState } from 'react';
import { Link } from 'react-router';
import { Info, TriangleAlert, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { announcementId, isInternalUrl, type AnnouncementContent } from '@/lib/siteContent';
import { useSiteContent } from '@/features/siteContent/api';

const DISMISSED_KEY = 'kw.announcement.dismissed';

const readDismissed = () => {
  try {
    return localStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
};

/** The bar as given; the admin editor uses this for its preview. */
export function AnnouncementView({ announcement: a, onDismiss, className }: { announcement: AnnouncementContent; onDismiss?: () => void; className?: string }) {
  const Icon = a.tone === 'warning' ? TriangleAlert : Info;
  const link = a.linkUrl && a.linkLabel;
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-3 rounded-xl border px-4 py-2.5 text-sm',
        a.tone === 'warning' ? 'border-danger/30 bg-danger/10' : 'border-accent/30 bg-accent-soft',
        className,
      )}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', a.tone === 'warning' ? 'text-danger' : 'text-accent')} aria-hidden="true" />
      <p className="flex-1">
        {a.message}
        {link && (
          <>
            {' '}
            {isInternalUrl(a.linkUrl) ? (
              <Link to={a.linkUrl} className="font-medium text-accent underline-offset-2 hover:underline">
                {a.linkLabel}
              </Link>
            ) : (
              <a
                href={a.linkUrl}
                className="font-medium text-accent underline-offset-2 hover:underline"
                {...(a.linkUrl.startsWith('https:') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                {a.linkLabel}
              </a>
            )}
          </>
        )}
      </p>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="-m-1 rounded p-1 text-ink-muted hover:text-ink" aria-label="Dismiss announcement">
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** Site-wide notice an admin turns on in Admin → Site content. Dismissed per message. */
export function AnnouncementBar({ className }: { className?: string }) {
  const { announcement } = useSiteContent();
  const [dismissed, setDismissed] = useState(readDismissed);
  if (!announcement.enabled) return null;
  const id = announcementId(announcement);
  if (dismissed === id) return null;
  const dismiss = () => {
    setDismissed(id);
    try {
      localStorage.setItem(DISMISSED_KEY, id);
    } catch {
      // private mode: hidden for this visit only
    }
  };
  return <AnnouncementView announcement={announcement} onDismiss={dismiss} className={className} />;
}
