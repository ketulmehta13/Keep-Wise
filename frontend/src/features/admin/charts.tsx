import { useId, useState, type ReactNode } from 'react';

/**
 * Small, dependency-free chart pieces for the Insights and Admin dashboards.
 * Single-series only: one accent hue for magnitude, recessive axes, a hover
 * tooltip per mark, and a table view for screen readers and exact values.
 */

export function StatTile({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">{label}</p>
      <p className="mt-1 font-display text-3xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}

export function ChartCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <h2 className="font-sans text-base font-semibold">{title}</h2>
      {subtitle && <p className="text-xs text-ink-muted">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const fmtWeek = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Vertical bars over time (e.g. saves per week). Hover/focus a bar for its exact value. */
export function WeeklyBars({ data, unit }: { data: Array<{ weekStart: string; count: number }>; unit: string }) {
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();
  if (!data.length) return null;
  const max = Math.max(1, ...data.map((d) => d.count));
  const step = Math.max(1, Math.ceil(max / 4));
  const top = step * Math.ceil(max / step);
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);

  return (
    <figure>
      <div className="flex gap-2">
        <div className="relative h-44 w-6 shrink-0 text-right text-[11px] tabular-nums text-ink-faint" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>
        <div className="relative h-44 flex-1">
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-line/70" style={{ bottom: `${(t / top) * 100}%` }} aria-hidden="true" />
          ))}
          <div className="absolute inset-0 flex items-end gap-0.5" role="group" aria-label={`${unit} per week`} aria-describedby={tableId}>
            {data.map((d, i) => (
              <button
                key={d.weekStart}
                type="button"
                className="group relative flex h-full flex-1 items-end focus:outline-none"
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                aria-label={`Week of ${fmtWeek(d.weekStart)}: ${d.count} ${unit}`}
              >
                <span
                  className="w-full rounded-t-[4px] bg-accent transition-opacity group-hover:opacity-80 group-focus-visible:ring-2 group-focus-visible:ring-accent/40"
                  style={{ height: d.count ? `${Math.max(2, (d.count / top) * 100)}%` : 0 }}
                />
                {active === i && (
                  <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded-md border border-line bg-surface px-2 py-1 text-xs shadow-sm">
                    <span className="font-semibold tabular-nums">{d.count}</span> {unit} · {fmtWeek(d.weekStart)}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="ml-8 mt-1 flex justify-between text-[11px] text-ink-faint" aria-hidden="true">
        <span>{fmtWeek(data[0]!.weekStart)}</span>
        <span>This week</span>
      </div>
      <details className="mt-2 text-xs text-ink-muted">
        <summary className="cursor-pointer">Show as table</summary>
        <table id={tableId} className="mt-2 w-full text-left">
          <thead>
            <tr>
              <th className="py-1 font-medium">Week of</th>
              <th className="py-1 text-right font-medium">{unit}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.weekStart} className="border-t border-line">
                <td className="py-1">{fmtWeek(d.weekStart)}</td>
                <td className="py-1 text-right tabular-nums">{d.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** Ranked horizontal bars with the value printed (doubles as its own table). */
export function RankedBars({ rows, empty = 'Nothing yet' }: { rows: Array<{ name: string; count: number }>; empty?: string }) {
  if (!rows.length) return <p className="text-sm text-ink-muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.count));
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map((r) => (
        <li key={r.name} className="text-sm">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <span className="truncate">{r.name}</span>
            <span className="shrink-0 tabular-nums text-ink-muted">{r.count}</span>
          </div>
          <div className="h-2 rounded-full bg-sunken" aria-hidden="true">
            <div className="h-2 rounded-full bg-accent" style={{ width: `${Math.max(3, (r.count / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
