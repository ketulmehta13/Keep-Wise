import { useState, type ReactNode } from 'react';
import { History, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { ApiError } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { FooterView } from '@/components/layout/SiteFooter';
import { AnnouncementView } from '@/components/layout/AnnouncementBar';
import {
  MAX_FOOTER_LINKS,
  announcementErrors,
  footerErrors,
  type AnnouncementContent,
  type FooterContent,
  type SiteBlockKey,
  type SiteContent,
} from '@/lib/siteContent';
import { useSiteBlock, useSiteBlockMutations, type SiteBlockVersion } from '@/features/siteContent/api';

const BLOCKS: Array<{ key: SiteBlockKey; label: string; description: string }> = [
  { key: 'footer', label: 'Footer', description: 'The tagline, links and copyright line at the bottom of the home page.' },
  { key: 'announcement', label: 'Announcement bar', description: 'A notice at the top of every page, for news or planned downtime.' },
];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function serverErrors(err: unknown): Record<string, string> {
  return err instanceof ApiError && err.status === 400 ? err.fieldErrors : {};
}

/**
 * Admin → Site content: edit the footer and announcement bar without touching code.
 * Every save is versioned and audited, and any earlier version can be put back.
 */
export function SiteContentEditor() {
  const [active, setActive] = useState<SiteBlockKey>('footer');
  const block = BLOCKS.find((b) => b.key === active)!;
  return (
    <section aria-labelledby="site-content-heading" className="mt-4 rounded-2xl border border-line bg-surface">
      <div className="p-4 sm:p-5">
        <h2 id="site-content-heading" className="font-sans text-base font-semibold">
          Site content
        </h2>
        <p className="text-xs text-ink-muted">Change what visitors see without editing code. Changes go live within a minute.</p>
      </div>
      <div role="tablist" aria-label="Site content blocks" className="flex gap-1 border-b border-line px-4 sm:px-5">
        {BLOCKS.map((b) => (
          <button
            key={b.key}
            type="button"
            role="tab"
            aria-selected={b.key === active}
            onClick={() => setActive(b.key)}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              b.key === active ? 'border-accent text-accent' : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            {b.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="p-4 sm:p-5">
        <p className="mb-4 text-sm text-ink-muted">{block.description}</p>
        {active === 'footer' ? <BlockEditor blockKey="footer" /> : <BlockEditor blockKey="announcement" />}
      </div>
    </section>
  );
}

function BlockEditor<K extends SiteBlockKey>({ blockKey }: { blockKey: K }) {
  const q = useSiteBlock(blockKey);
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.error || !q.data) return <p className="text-sm text-danger">Couldn’t load this block. {q.error?.message}</p>;
  // Keyed on the version so a save, restore or reload starts the form afresh.
  return <BlockForm key={`${blockKey}-${q.data.block.version}`} blockKey={blockKey} block={q.data.block} history={q.data.history} />;
}

function BlockForm<K extends SiteBlockKey>({
  blockKey,
  block,
  history,
}: {
  blockKey: K;
  block: { data: SiteContent[K]; version: number; updatedAt: string | null; isDefault: boolean };
  history: SiteBlockVersion<K>[];
}) {
  const [draft, setDraft] = useState<SiteContent[K]>(block.data);
  const { save, restore, reload } = useSiteBlockMutations(blockKey);
  const local =
    blockKey === 'footer' ? footerErrors(draft as FooterContent) : announcementErrors(draft as AnnouncementContent);
  const errors = { ...serverErrors(save.error), ...local };
  const dirty = !same(draft, block.data);

  const onConflict = (err: unknown) => {
    if (err instanceof ApiError && err.status === 409) {
      toast.error(err.message, { action: { label: 'Reload', onClick: () => void reload() } });
      return true;
    }
    return false;
  };

  const submit = () =>
    save.mutate(
      { data: draft, expectedVersion: block.version },
      {
        onSuccess: () => toast.success('Saved. It’s live within a minute.'),
        onError: (err) => {
          if (!onConflict(err)) toast.error(err.message);
        },
      },
    );

  const restoreTo = (version: number) =>
    restore.mutate(
      { version, expectedVersion: block.version },
      {
        onSuccess: () => toast.success(`Version ${version} is back`),
        onError: (err) => {
          if (!onConflict(err)) toast.error(err.message);
        },
      },
    );

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-col gap-5"
        noValidate
      >
        {blockKey === 'footer' ? (
          <FooterFields value={draft as FooterContent} onChange={(v) => setDraft(v as SiteContent[K])} errors={errors} />
        ) : (
          <AnnouncementFields value={draft as AnnouncementContent} onChange={(v) => setDraft(v as SiteContent[K])} errors={errors} />
        )}

        <Preview>
          {blockKey === 'footer' ? (
            <FooterView footer={draft as FooterContent} />
          ) : (draft as AnnouncementContent).enabled && (draft as AnnouncementContent).message ? (
            <AnnouncementView announcement={draft as AnnouncementContent} />
          ) : (
            <p className="text-center text-sm text-ink-faint">The bar is off, so visitors see nothing.</p>
          )}
        </Preview>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={save.isPending} disabled={!dirty || Object.keys(local).length > 0}>
            Save and publish
          </Button>
          {dirty && (
            <Button type="button" variant="ghost" onClick={() => setDraft(block.data)}>
              Discard changes
            </Button>
          )}
          <span className="text-xs text-ink-muted">
            {block.isDefault ? 'Showing the built-in default' : `Version ${block.version}${block.updatedAt ? ` · saved ${timeAgo(block.updatedAt)}` : ''}`}
          </span>
        </div>
      </form>

      <aside aria-labelledby={`${blockKey}-history`} className="rounded-xl border border-line p-4">
        <h3 id={`${blockKey}-history`} className="flex items-center gap-2 text-sm font-semibold">
          <History className="size-4 text-ink-muted" aria-hidden="true" /> History
        </h3>
        {history.length === 0 ? (
          <p className="mt-2 text-xs text-ink-muted">No saves yet. Each save is kept here so you can go back.</p>
        ) : (
          <ol className="mt-2 flex flex-col divide-y divide-line">
            {history.map((h) => (
              <li key={h.version} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span>
                  Version {h.version}
                  <span className="block text-xs text-ink-muted">{timeAgo(h.createdAt)}</span>
                </span>
                {h.version === block.version ? (
                  <span className="text-xs font-medium text-accent">Live</span>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => restoreTo(h.version)} disabled={restore.isPending}>
                    <RotateCcw className="size-3.5" aria-hidden="true" /> Restore
                  </Button>
                )}
              </li>
            ))}
          </ol>
        )}
      </aside>
    </div>
  );
}

function Preview({ children }: { children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">Preview</p>
      <div className="rounded-xl border border-dashed border-line bg-paper p-4">{children}</div>
    </div>
  );
}

function FooterFields({ value: f, onChange, errors }: { value: FooterContent; onChange: (f: FooterContent) => void; errors: Record<string, string> }) {
  const setLink = (i: number, patch: Partial<FooterContent['links'][number]>) =>
    onChange({ ...f, links: f.links.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  return (
    <>
      <Input label="Tagline" value={f.tagline} maxLength={160} onChange={(e) => onChange({ ...f, tagline: e.target.value })} error={errors.tagline} />
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1.5 text-sm font-medium">Links</legend>
        {f.links.length === 0 && <p className="text-xs text-ink-muted">No links. Add one below.</p>}
        {f.links.map((l, i) => (
          <div key={i} className="grid items-start gap-2 sm:grid-cols-[12rem_minmax(0,1fr)_auto]">
            <Input label={`Link ${i + 1} label`} hideLabel placeholder="Label" value={l.label} maxLength={40} onChange={(e) => setLink(i, { label: e.target.value })} error={errors[`links.${i}.label`]} />
            <Input
              label={`Link ${i + 1} address`}
              hideLabel
              placeholder="https://…, mailto:… or /privacy"
              value={l.url}
              onChange={(e) => setLink(i, { url: e.target.value })}
              error={errors[`links.${i}.url`]}
            />
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove link ${i + 1}`} onClick={() => onChange({ ...f, links: f.links.filter((_, j) => j !== i) })}>
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={f.links.length >= MAX_FOOTER_LINKS}
            onClick={() => onChange({ ...f, links: [...f.links, { label: '', url: '' }] })}
          >
            <Plus className="size-4" aria-hidden="true" /> Add link
          </Button>
          <span className="ml-2 text-xs text-ink-muted">Up to {MAX_FOOTER_LINKS}</span>
        </div>
      </fieldset>
      <Input
        label="Copyright line"
        value={f.copyright}
        maxLength={100}
        hint="{year} becomes the current year"
        onChange={(e) => onChange({ ...f, copyright: e.target.value })}
        error={errors.copyright}
      />
    </>
  );
}

function AnnouncementFields({
  value: a,
  onChange,
  errors,
}: {
  value: AnnouncementContent;
  onChange: (a: AnnouncementContent) => void;
  errors: Record<string, string>;
}) {
  return (
    <>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={a.enabled} onChange={(e) => onChange({ ...a, enabled: e.target.checked })} />
        Show the bar to everyone
      </label>
      <Input label="Message" value={a.message} maxLength={200} onChange={(e) => onChange({ ...a, message: e.target.value })} error={errors.message} />
      <Select label="Style" value={a.tone} onChange={(e) => onChange({ ...a, tone: e.target.value as AnnouncementContent['tone'] })} className="sm:w-48">
        <option value="info">Information</option>
        <option value="warning">Warning</option>
      </Select>
      <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <Input label="Link label (optional)" value={a.linkLabel} maxLength={40} onChange={(e) => onChange({ ...a, linkLabel: e.target.value })} error={errors.linkLabel} />
        <Input
          label="Link address (optional)"
          placeholder="https://…, mailto:… or /privacy"
          value={a.linkUrl}
          onChange={(e) => onChange({ ...a, linkUrl: e.target.value })}
          error={errors.linkUrl}
        />
      </div>
    </>
  );
}
