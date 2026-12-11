import { useQuery } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { PageTransition } from '@/components/layout/PageTransition';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { api, ApiError } from '@/lib/api';
import { formatBytes, timeAgo } from '@/lib/format';
import { useMe } from '@/features/auth/hooks';
import { TYPE_LABELS, type ItemType } from '@/features/items/types';
import { ChartCard, RankedBars, StatTile } from './charts';
import { useClaudeEnabled } from '@/features/search/hooks';
import { SiteContentEditor } from './SiteContentEditor';

interface AdminStats {
  generatedAt: string;
  users: { total: number; new7d: number; new30d: number; active7d: number; disabled: number };
  items: { total: number; new7d: number; privateNotes: number; failedProcessing: number; byType: Record<ItemType, number> };
  storage: { files: number; bytes: number };
  collections: { total: number; shared: number; public: number };
  ai30d: { calls: number; failures: number; costUsd: number; byFeature: Record<string, { calls: number; costUsd: number }> };
}

interface AuditRow {
  id: string;
  actorId: string | null;
  actorRole: string;
  action: string;
  targetUserId: string | null;
  status: number | null;
  createdAt: string;
}

const short = (id: string | null) => (id ? `…${id.slice(-6)}` : '—');

/**
 * Admin dashboard: platform totals only. By design there's no way to browse users'
 * libraries here, and opening this page is itself recorded in the audit log.
 */
export default function AdminPage() {
  const { data: me } = useMe();
  const isAdmin = me?.role === 'admin';
  const claude = useClaudeEnabled();
  const stats = useQuery({ queryKey: ['admin', 'stats'], queryFn: () => api<AdminStats>('/admin/stats'), enabled: isAdmin, staleTime: 60_000 });
  const audit = useQuery({
    queryKey: ['admin', 'audit'],
    queryFn: () => api<{ entries: AuditRow[] }>('/admin/audit?limit=25').then((r) => r.entries),
    enabled: isAdmin,
  });

  if (!isAdmin || (stats.error instanceof ApiError && stats.error.status === 403)) {
    return <EmptyState icon={ShieldAlert} title="Admins only" description="This page shows platform statistics to administrators." />;
  }
  if (stats.isPending || !stats.data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true" aria-label="Loading">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
    );
  }

  const s = stats.data;
  return (
    <PageTransition>
      <header className="mb-6">
        <h1 className="text-3xl font-semibold sm:text-4xl">Admin</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted">
          Totals across all accounts — no individual libraries are visible. Every visit to this page is recorded in the audit log below.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Users" value={s.users.total} hint={`+${s.users.new7d} this week · +${s.users.new30d} in 30 days`} />
        <StatTile label="Active (7 days)" value={s.users.active7d} hint={`${s.users.disabled} suspended`} />
        <StatTile label="Items" value={s.items.total} hint={`+${s.items.new7d} this week · ${s.items.failedProcessing} failed`} />
        {claude && (
          <StatTile label="AI cost (30 days)" value={`$${s.ai30d.costUsd.toFixed(2)}`} hint={`${s.ai30d.calls} calls · ${s.ai30d.failures} failed`} />
        )}
        <StatTile label="Storage" value={formatBytes(s.storage.bytes)} hint={`${s.storage.files} uploaded files`} />
        <StatTile label="Collections" value={s.collections.total} hint={`${s.collections.shared} shared · ${s.collections.public} public`} />
        <StatTile label="Private notes" value={s.items.privateNotes} hint="Encrypted; contents never visible" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartCard title="Items by type">
          <RankedBars
            rows={Object.entries(s.items.byType)
              .filter(([, n]) => n > 0)
              .sort((a, b) => b[1] - a[1])
              .map(([type, count]) => ({ name: TYPE_LABELS[type as ItemType], count }))}
          />
        </ChartCard>
        {claude && (
        <ChartCard title="AI calls by feature" subtitle="Last 30 days">
          <RankedBars
            rows={Object.entries(s.ai30d.byFeature)
              .sort((a, b) => b[1].calls - a[1].calls)
              .map(([feature, v]) => ({ name: `${feature} · $${v.costUsd.toFixed(2)}`, count: v.calls }))}
            empty="No AI calls in the last 30 days"
          />
        </ChartCard>
        )}
      </div>

      <SiteContentEditor />

      <section aria-labelledby="audit-heading" className="mt-4 rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <h2 id="audit-heading" className="font-sans text-base font-semibold">
          Audit log
        </h2>
        <p className="text-xs text-ink-muted">Every admin request, newest first. Accounts are shown by id only.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="text-xs text-ink-muted">
              <tr>
                <th className="py-2 font-medium">When</th>
                <th className="py-2 font-medium">Action</th>
                <th className="py-2 font-medium">By</th>
                <th className="py-2 font-medium">Account</th>
                <th className="py-2 text-right font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {(audit.data ?? []).map((e) => (
                <tr key={e.id} className="border-t border-line">
                  <td className="py-2 text-ink-muted">{timeAgo(e.createdAt)}</td>
                  <td className="py-2 font-mono text-xs">{e.action}</td>
                  <td className="py-2 font-mono text-xs">
                    {e.actorRole} {short(e.actorId)}
                  </td>
                  <td className="py-2 font-mono text-xs">{short(e.targetUserId)}</td>
                  <td className={`py-2 text-right tabular-nums ${e.status && e.status >= 400 ? 'text-danger' : 'text-ink-muted'}`}>{e.status ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="mt-3 text-xs text-ink-faint">Updated {timeAgo(s.generatedAt)}</p>
    </PageTransition>
  );
}
