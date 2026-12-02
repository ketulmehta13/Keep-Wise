import { useState } from 'react';
import { Pencil, Plus, Trash2, Workflow, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageTransition } from '@/components/layout/PageTransition';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';
import { ApiError } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { CollectionSelect } from '@/features/collections/CollectionSelect';
import { useCollections } from '@/features/collections/hooks';
import {
  ACTION_LABELS,
  FIELD_LABELS,
  OPERATOR_LABELS,
  previewRule,
  useDeleteRule,
  useRules,
  useSaveRule,
  type Rule,
  type RuleAction,
  type RuleCondition,
  type RuleInput,
} from './api';

/** Rules engine: "when an item matches …, do …" — runs on every new save (after AI tagging). */
export default function RulesPage() {
  const { data: rules, isPending } = useRules();
  const [editing, setEditing] = useState<Rule | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Rule | null>(null);
  const save = useSaveRule();
  const del = useDeleteRule();

  return (
    <PageTransition>
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold sm:text-4xl">Rules</h1>
          <p className="mt-1 max-w-xl text-sm text-ink-muted">
            Automate your library: tag, file, favourite or archive new saves that match conditions. Rules run after AI tagging, so they can use its
            category and tags.
          </p>
        </div>
        <Button className="h-11 shrink-0" onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden="true" /> New rule
        </Button>
      </header>

      {isPending ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : !rules?.length ? (
        <EmptyState
          icon={Workflow}
          title="No rules yet"
          description="For example: when the domain is github.com, add the tag “code” and move it to Dev."
          action={<Button onClick={() => setEditing('new')}>Create your first rule</Button>}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {rules.map((rule) => (
            <li key={rule.id} className={cn('rounded-2xl border border-line bg-surface p-4 sm:p-5', !rule.enabled && 'opacity-70')}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{rule.name}</p>
                  <RuleSummary rule={rule} />
                  <p className="mt-2 text-xs text-ink-faint">
                    {rule.timesApplied && rule.lastAppliedAt ? `Applied ${rule.timesApplied}× · last ${timeAgo(rule.lastAppliedAt)}` : 'Not applied yet'}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <label className="mr-2 inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-5 accent-[var(--kw-accent)]"
                      checked={rule.enabled}
                      onChange={(e) =>
                        save.mutate({ id: rule.id, body: { ...toInput(rule), enabled: e.target.checked } }, { onError: (err) => toast.error(err.message) })
                      }
                    />
                    Enabled
                  </label>
                  <Button variant="ghost" size="icon" aria-label={`Edit ${rule.name}`} onClick={() => setEditing(rule)}>
                    <Pencil className="size-4" aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${rule.name}`} className="text-danger hover:text-danger" onClick={() => setDeleting(rule)}>
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'New rule' : 'Edit rule'}
        description="Rules apply to items saved from now on."
        className="sm:max-w-2xl"
      >
        {editing !== null && <RuleForm rule={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={`Delete “${deleting?.name ?? ''}”?`}
        message="Items it already changed stay as they are."
        confirmLabel="Delete rule"
        danger
        loading={del.isPending}
        onConfirm={() => {
          if (!deleting) return;
          del.mutate(deleting.id, {
            onSuccess: () => {
              toast.success('Rule deleted');
              setDeleting(null);
            },
            onError: (err) => toast.error(err.message),
          });
        }}
      />
    </PageTransition>
  );
}

function RuleSummary({ rule }: { rule: Rule }) {
  const { data: collections = [] } = useCollections();
  const actionText = (a: RuleAction) => {
    if (a.type === 'addTag') return `tag #${a.value}`;
    if (a.type === 'moveToCollection') return `move to ${collections.find((c) => c.id === a.value)?.name ?? 'a collection'}`;
    return a.type === 'favourite' ? 'favourite' : 'archive';
  };
  return (
    <p className="mt-1 text-sm text-ink-muted">
      <span className="font-medium text-ink">When</span>{' '}
      {rule.conditions.map((c, i) => (
        <span key={i}>
          {i > 0 && <span className="font-medium text-ink"> {rule.match === 'all' ? 'and' : 'or'} </span>}
          {FIELD_LABELS[c.field].toLowerCase()} {OPERATOR_LABELS[c.operator]} “{c.value}”
        </span>
      ))}
      <span className="font-medium text-ink"> → </span>
      {rule.actions.map(actionText).join(', ')}
    </p>
  );
}

const toInput = (r: Rule): RuleInput => ({
  name: r.name,
  enabled: r.enabled,
  priority: r.priority,
  match: r.match,
  conditions: r.conditions,
  actions: r.actions.map((a) => (a.value ? { type: a.type, value: a.value } : { type: a.type })),
});

const EMPTY: RuleInput = {
  name: '',
  enabled: true,
  priority: 0,
  match: 'all',
  conditions: [{ field: 'domain', operator: 'contains', value: '' }],
  actions: [{ type: 'addTag', value: '' }],
};

function RuleForm({ rule, onDone }: { rule: Rule | null; onDone: () => void }) {
  const [form, setForm] = useState<RuleInput>(() => (rule ? toInput(rule) : EMPTY));
  const [preview, setPreview] = useState<{ count: number; sample: Array<{ id: string; title: string }> } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = useSaveRule();

  const set = (patch: Partial<RuleInput>) => {
    setForm((f) => ({ ...f, ...patch }));
    setPreview(null);
  };
  const setCondition = (i: number, patch: Partial<RuleCondition>) =>
    set({ conditions: form.conditions.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const setAction = (i: number, patch: Partial<RuleAction>) => set({ actions: form.actions.map((a, j) => (j === i ? { ...a, ...patch } : a)) });

  const body = (): RuleInput => ({
    ...form,
    name: form.name.trim(),
    conditions: form.conditions.map((c) => ({ ...c, value: c.value.trim() })),
    actions: form.actions.map((a) => (a.type === 'favourite' || a.type === 'archive' ? { type: a.type } : { type: a.type, value: a.value?.trim() })),
  });

  const runPreview = async () => {
    setPreviewing(true);
    setError(null);
    try {
      const b = body();
      setPreview(await previewRule({ ...b, name: b.name || 'Preview' }));
    } catch (err) {
      setError(err instanceof ApiError ? firstError(err) : (err as Error).message);
    } finally {
      setPreviewing(false);
    }
  };

  const submit = () => {
    setError(null);
    save.mutate(
      { id: rule?.id, body: body() },
      {
        onSuccess: () => {
          toast.success(rule ? 'Rule updated' : 'Rule created');
          onDone();
        },
        onError: (err) => setError(err instanceof ApiError ? firstError(err) : err.message),
      },
    );
  };

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Input label="Name" value={form.name} maxLength={80} required placeholder="e.g. GitHub → Dev" onChange={(e) => set({ name: e.target.value })} />

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium">
          When
          <Select label="Match" hideLabel size="sm" className="w-36" value={form.match} onChange={(e) => set({ match: e.target.value as RuleInput['match'] })}>
            <option value="all">all match</option>
            <option value="any">any matches</option>
          </Select>
        </legend>
        {form.conditions.map((c, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 rounded-xl bg-sunken p-2 sm:grid-cols-[9rem_10rem_1fr_auto] sm:items-end">
            <Select label="Field" hideLabel size="sm" value={c.field} onChange={(e) => setCondition(i, { field: e.target.value as RuleCondition['field'] })}>
              {Object.entries(FIELD_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
            <Select label="Operator" hideLabel size="sm" value={c.operator} onChange={(e) => setCondition(i, { operator: e.target.value as RuleCondition['operator'] })}>
              {Object.entries(OPERATOR_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
            <div className="col-span-2 sm:col-span-1">
              <Input
                label="Value"
                hideLabel
                className="h-9"
                value={c.value}
                maxLength={200}
                required
                placeholder={c.field === 'domain' ? 'github.com' : c.operator === 'matches' ? 'regular expression' : 'text'}
                onChange={(e) => setCondition(i, { value: e.target.value })}
              />
            </div>
            <RemoveButton
              label="Remove condition"
              disabled={form.conditions.length === 1}
              onClick={() => set({ conditions: form.conditions.filter((_, j) => j !== i) })}
            />
          </div>
        ))}
        {form.conditions.length < 10 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-10 self-start"
            onClick={() => set({ conditions: [...form.conditions, { field: 'title', operator: 'contains', value: '' }] })}
          >
            <Plus className="size-4" aria-hidden="true" /> Add condition
          </Button>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium">Then</legend>
        {form.actions.map((a, i) => (
          <div key={i} className="grid grid-cols-[1fr_auto] gap-2 rounded-xl bg-sunken p-2 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
            <Select
              label="Action"
              hideLabel
              size="sm"
              value={a.type}
              onChange={(e) => setAction(i, { type: e.target.value as RuleAction['type'], value: '' })}
            >
              {Object.entries(ACTION_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
            <div className="order-last col-span-2 sm:order-none sm:col-span-1">
              {a.type === 'addTag' && (
                <Input
                  label="Tag"
                  hideLabel
                  className="h-9"
                  value={a.value ?? ''}
                  maxLength={40}
                  required
                  placeholder="tag name"
                  onChange={(e) => setAction(i, { value: e.target.value })}
                />
              )}
              {a.type === 'moveToCollection' && (
                <CollectionSelect hideLabel size="sm" noneLabel="Choose a collection…" value={a.value || null} onChange={(id) => setAction(i, { value: id ?? '' })} />
              )}
            </div>
            <RemoveButton label="Remove action" disabled={form.actions.length === 1} onClick={() => set({ actions: form.actions.filter((_, j) => j !== i) })} />
          </div>
        ))}
        {form.actions.length < 10 && (
          <Button type="button" variant="ghost" size="sm" className="h-10 self-start" onClick={() => set({ actions: [...form.actions, { type: 'favourite' }] })}>
            <Plus className="size-4" aria-hidden="true" /> Add action
          </Button>
        )}
      </fieldset>

      {preview && (
        <div role="status" className="rounded-xl border border-line p-3 text-sm">
          <p className="font-medium">Would match {preview.count} of your 200 most recent items.</p>
          {preview.sample.length > 0 && (
            <ul className="mt-1 text-ink-muted">
              {preview.sample.map((s) => (
                <li key={s.id} className="truncate">
                  · {s.title || 'Untitled'}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button type="button" variant="secondary" loading={previewing} onClick={runPreview}>
          Test on my library
        </Button>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            {rule ? 'Save rule' : 'Create rule'}
          </Button>
        </div>
      </div>
    </form>
  );
}

function RemoveButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-9 place-items-center justify-self-end rounded-lg text-ink-muted hover:bg-surface hover:text-ink disabled:invisible"
    >
      <X className="size-4" aria-hidden="true" />
    </button>
  );
}

function firstError(err: ApiError): string {
  const fields = Object.values(err.fieldErrors);
  return fields[0] ?? err.message;
}
