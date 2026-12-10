import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Flag, FolderSearch } from 'lucide-react';
import { toast } from 'sonner';
import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { EmptyState } from '@/components/ui/EmptyState';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { TagChip } from '@/components/ui/TagChip';
import { hostname, timeAgo } from '@/lib/format';
import { SmartImage } from '@/components/ui/SmartImage';
import { useMe } from '@/features/auth/hooks';
import { ITEM_GRID } from '@/features/items/components/layout';
import { getPublicCollection, reportCollection } from '@/features/sharing/api';

/** Read-only, no-login page for a collection its owner made public. */
export default function PublicCollectionPage() {
  const { slug = '' } = useParams();
  const { data: user } = useMe();
  const [reporting, setReporting] = useState(false);
  const page = useQuery({ queryKey: ['public', slug], queryFn: () => getPublicCollection(slug), retry: false });

  return (
    <div className="min-h-dvh bg-paper">
      <header className="mx-auto flex max-w-[96rem] items-center justify-between px-[max(1rem,env(safe-area-inset-left))] pt-[max(1.25rem,env(safe-area-inset-top))] pb-4 sm:px-8">
        <Link to="/" aria-label="KeepWise home">
          <Logo />
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {!user && (
            <Link to="/register" className={buttonClasses('primary', 'md')}>
              Start your own
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-[96rem] px-[max(1rem,env(safe-area-inset-left))] pb-16 sm:px-8">
        {page.isPending ? (
          <div className={ITEM_GRID}>
            {Array.from({ length: 6 }, (_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : page.isError ? (
          <EmptyState icon={FolderSearch} title="This collection isn’t public" description="It may have been made private or removed." />
        ) : (
          <>
            <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-sm text-ink-muted">A collection by {page.data.collection.ownerName}</p>
                <h1 className="mt-1 text-3xl font-semibold sm:text-5xl">
                  {page.data.collection.emoji && <span className="mr-2">{page.data.collection.emoji}</span>}
                  {page.data.collection.name}
                </h1>
                {page.data.collection.description && <p className="mt-3 max-w-2xl text-lg text-ink-muted">{page.data.collection.description}</p>}
              </div>
              <Button variant="ghost" size="sm" className="h-10 self-start text-ink-muted" onClick={() => setReporting(true)}>
                <Flag className="size-4" aria-hidden="true" /> Report
              </Button>
            </div>

            {page.data.items.length === 0 ? (
              <EmptyState icon={FolderSearch} title="Nothing here yet" />
            ) : (
              <ul className={ITEM_GRID}>
                {page.data.items.map((item) => {
                  return (
                    <li key={item.id} className="flex">
                      <article className="flex w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface">
                        {item.coverImage && (
                          <div className="aspect-[16/9] w-full overflow-hidden bg-sunken">
                            <SmartImage src={item.coverImage} width={480} height={270} className="size-full object-cover" />
                          </div>
                        )}
                        <div className="flex flex-1 flex-col gap-2 p-4">
                          <p className="truncate text-xs text-ink-muted">
                            {item.siteName ?? hostname(item.url) ?? item.type} · {timeAgo(item.createdAt)}
                          </p>
                          <h2 className="line-clamp-2 font-display text-[1.05rem] font-semibold leading-snug">
                            {item.url ? (
                              <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-accent">
                                {item.title}
                              </a>
                            ) : (
                              item.title
                            )}
                          </h2>
                          {item.summary && <p className="line-clamp-3 text-sm leading-relaxed text-ink-muted">{item.summary}</p>}
                          {item.tags.length > 0 && (
                            <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                              {item.tags.slice(0, 4).map((t) => (
                                <TagChip key={t} name={t} />
                              ))}
                            </div>
                          )}
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </main>

      <Dialog open={reporting} onClose={() => setReporting(false)} title="Report this collection" description="Reports are reviewed by the KeepWise team.">
        {user ? <ReportForm slug={slug} onDone={() => setReporting(false)} /> : (
          <Link to="/login" state={{ from: `/c/${slug}` }} className={buttonClasses('primary', 'md', 'w-full')}>
            Sign in to report
          </Link>
        )}
      </Dialog>
    </div>
  );
}

function ReportForm({ slug, onDone }: { slug: string; onDone: () => void }) {
  const [reason, setReason] = useState('spam');
  const [details, setDetails] = useState('');
  const report = useMutation({
    mutationFn: () => reportCollection(slug, reason, details),
    onSuccess: () => {
      toast.success('Thanks — we’ll take a look');
      onDone();
    },
    onError: (err) => toast.error(err.message),
  });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        report.mutate();
      }}
    >
      <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
        <option value="spam">Spam or scam</option>
        <option value="abuse">Harassment or hate</option>
        <option value="illegal">Illegal content</option>
        <option value="copyright">Copyright</option>
        <option value="other">Something else</option>
      </Select>
      <Textarea label="Details (optional)" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
      <Button type="submit" loading={report.isPending}>
        Send report
      </Button>
    </form>
  );
}
