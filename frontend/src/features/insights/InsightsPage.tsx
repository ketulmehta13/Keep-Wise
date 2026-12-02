import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, ExternalLink, RotateCw } from 'lucide-react';
import { toast } from 'sonner';
import { PageTransition } from '@/components/layout/PageTransition';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { Button } from '@/components/ui/Button';
import { api } from '@/lib/api';
import { formatDuration, hostname, timeAgo } from '@/lib/format';
import { useDeleteItem } from '@/features/items/hooks';
import { TYPE_LABELS, type ItemType } from '@/features/items/types';
import { ChartCard, RankedBars, StatTile, WeeklyBars } from './charts';
import { useClaudeEnabled } from '@/features/search/hooks';

interface Insights {
  totals: { all: number; unread: number; favourites: number; archived: number; privateNotes: number; timeSpentSec: number; highlights: number; readLast30d: number };
  savesByWeek: Array<{ weekStart: string; count: number }>;
  byType: Record<ItemType, number>;
  topTags: Array<{ name: string; count: number }>;
  topSites: Array<{ name: string; count: number }>;
  categories: Array<{ name: string; count: number }>;
  deadLinks: Array<{ id: string; title: string; url: string; httpStatus: number | null; lastCheckedAt: string | null }>;
}

const KEY = ['insights'] as const;

/** Your library at a glance: what you save, what you read, and links that broke. */
export default function InsightsPage() {
  const { data, isPending } = useQuery({ queryKey: KEY, queryFn: () => api<Insights>('/insights'), staleTime: 60_000 });
  const claude = useClaudeEnabled();

  if (isPending) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true" aria-label="Loading insights">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
        <Skeleton className="h-64 sm:col-span-2 xl:col-span-4" />
      </div>
    );
  }
  if (!data || data.totals.all === 0) {
    return <EmptyState icon={BarChart3} title="No insights yet" description="Save a few things and come back — charts of what you save and read appear here." />;
  }

  const t = data.totals;
  const readShare = t.all ? Math.round(((t.all - t.unread - t.archived) / t.all) * 100) : 0;
  const thisWeek = data.savesByWeek.at(-1)?.count ?? 0;

  return (
    <PageTransition>
      <header className="mb-6">
        <h1 className="text-3xl font-semibold sm:text-4xl">Insights</h1>
        <p className="mt-1 text-sm text-ink-muted">Only you can see these numbers.</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Saved" value={t.all} hint={`${thisWeek} this week`} />
        <StatTile label="Unread" value={t.unread} hint={`${Math.max(0, readShare)}% of your library read`} />
        <StatTile label="Read in 30 days" value={t.readLast30d} hint={t.timeSpentSec ? `${formatDuration(t.timeSpentSec)} in the reader` : undefined} />
        <StatTile label="Highlights" value={t.highlights} hint={`${t.favourites} favourites · ${t.privateNotes} private notes`} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ChartCard title="Saves per week" subtitle="Last 12 weeks">
            <WeeklyBars data={data.savesByWeek} unit="saves" />
          </ChartCard>
        </div>
        <ChartCard title="What you save">
          <RankedBars rows={Object.entries(data.byType).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([type, count]) => ({ name: TYPE_LABELS[type as ItemType], count }))} />
        </ChartCard>
        <ChartCard title="Top tags">
          <RankedBars rows={data.topTags.map((x) => ({ ...x, name: `#${x.name}` }))} empty="No tags yet" />
        </ChartCard>
        <ChartCard title="Top sources">
          <RankedBars rows={data.topSites} empty="No links yet" />
        </ChartCard>
        {claude && (
          <ChartCard title="Categories" subtitle="From AI enrichment">
            <RankedBars rows={data.categories} empty="No categories yet" />
          </ChartCard>
        )}
      </div>

      <DeadLinks links={data.deadLinks} />
    </PageTransition>
  );
}

function DeadLinks({ links }: { links: Insights['deadLinks'] }) {
  const qc = useQueryClient();
  const del = useDeleteItem();
  const recheck = useMutation({
    mutationFn: (id: string) => api<{ verdict: string; linkHealth: string }>(`/insights/links/${id}/check`, { method: 'POST' }),
    onSuccess: (r) => {
      toast[r.linkHealth === 'ok' ? 'success' : 'message'](r.linkHealth === 'ok' ? 'It works again' : 'Still not reachable');
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <section aria-labelledby="dead-heading" className="mt-4 rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <h2 id="dead-heading" className="font-sans text-base font-semibold">
        Broken links
      </h2>
      <p className="text-xs text-ink-muted">Checked in the background every week; a link is marked broken after failing twice.</p>
      {links.length === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">All your saved links are working.</p>
      ) : (
        <ul className="mt-3 flex flex-col divide-y divide-line">
          {links.map((l) => (
            <li key={l.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <Link to={`/app/items/${l.id}`} className="block truncate font-medium hover:text-accent">
                  {l.title || l.url}
                </Link>
                <p className="truncate text-xs text-ink-muted">
                  {hostname(l.url)}
                  {l.httpStatus ? ` · HTTP ${l.httpStatus}` : ' · unreachable'}
                  {l.lastCheckedAt ? ` · checked ${timeAgo(l.lastCheckedAt)}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <a
                  href={`https://web.archive.org/web/*/${encodeURIComponent(l.url)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1 rounded-lg px-3 text-sm text-ink-muted hover:bg-sunken hover:text-ink"
                >
                  <ExternalLink className="size-4" aria-hidden="true" /> Archive
                </a>
                <Button variant="ghost" size="sm" className="h-9" loading={recheck.isPending && recheck.variables === l.id} onClick={() => recheck.mutate(l.id)}>
                  <RotateCw className="size-4" aria-hidden="true" /> Check
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 text-danger hover:text-danger"
                  onClick={() => del.mutate(l.id, { onSuccess: () => void qc.invalidateQueries({ queryKey: KEY }), onError: (err) => toast.error(err.message) })}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
