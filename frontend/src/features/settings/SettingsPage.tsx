import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Bookmark,
  Download,
  Globe,
  HardDriveDownload,
  HardDriveUpload,
  Lock,
  Mail,
  Moon,
  Palette,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  User as UserIcon,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { SETTINGS_SECTIONS, availableSections, currentSection, groupedSections, type SettingsSectionId } from '@/lib/settingsSections';
import { useCollections } from '@/features/collections/hooks';
import { toast } from 'sonner';
import { PageTransition } from '@/components/layout/PageTransition';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { ApiError, api } from '@/lib/api';
import { Dialog } from '@/components/ui/Dialog';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { formatDate } from '@/lib/format';
import { invalidateLibrary } from '@/features/items/hooks';
import { useThemeStore } from '@/stores/theme.store';
import { useAiStatus, useAiUsage, useClaudeEnabled } from '@/features/search/hooks';
import type { AiUsageToday } from '@/features/search/api';
import { resetPhrase, usagePercent, usageText } from '@/lib/aiLimits';
import { ExportPanel, ImportPanel } from '@/features/transfer/ImportExportPanel';
import { promptInstall, usePwaStore } from '@/lib/pwa';
import { clearOfflineData } from '@/lib/offline';
import { OfflineSettings } from '@/features/offline/OfflineSettings';
import { BrowserSavePanel } from './BrowserSavePanel';
import { useChangePassword, useLogoutAll, useMe, useUpdateMe } from '@/features/auth/hooks';
import {
  changePasswordSchema,
  profileSchema,
  type ChangePasswordValues,
  type ProfileValues,
} from '@/features/auth/schemas';
import type { ThemeMode, User } from '@/types/api';

const SECTION_ICONS: Record<SettingsSectionId, LucideIcon> = {
  profile: UserIcon,
  appearance: Palette,
  ai: Sparkles,
  digest: Mail,
  app: Smartphone,
  browser: Bookmark,
  offline: HardDriveDownload,
  import: HardDriveUpload,
  sharing: Users,
  privacy: ShieldCheck,
  security: Lock,
};

/** The open section on the right: its title, what it's for, then its settings. */
function Section({ id, children }: { id: SettingsSectionId; children: ReactNode }) {
  const meta = SETTINGS_SECTIONS.find((s) => s.id === id)!;
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="rounded-2xl border border-line bg-surface p-5 sm:p-8">
      <header className="mb-6 border-b border-line pb-5">
        <h2 id={`${id}-title`} tabIndex={-1} className="text-2xl font-semibold focus:outline-none">
          {meta.label}
        </h2>
        <p className="mt-1 text-sm text-ink-muted">{meta.description}</p>
      </header>
      <div className="max-w-2xl">{children}</div>
    </section>
  );
}

function ProfileForm({ user }: { user: User }) {
  const update = useUpdateMe();
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    reset,
  } = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: { name: user.name } });

  const onSubmit = handleSubmit((values) =>
    update.mutate(values, {
      onSuccess: (u) => {
        reset({ name: u.name });
        toast.success('Profile updated');
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Input label="Name" autoComplete="name" error={errors.name?.message} {...register('name')} />
      <Input label="Email" value={user.email} disabled readOnly hint="Email can’t be changed yet." />
      <Button type="submit" loading={update.isPending} disabled={!isDirty} className="self-start">
        Save changes
      </Button>
    </form>
  );
}

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

function ThemePicker() {
  const mode = useThemeStore((s) => s.mode);
  const setMode = useThemeStore((s) => s.setMode);
  const update = useUpdateMe();

  const choose = (value: ThemeMode) => {
    setMode(value);
    update.mutate({ preferences: { theme: value } }); // sync across devices
  };

  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-3">
      {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mode === value}
          onClick={() => choose(value)}
          className={cn(
            'flex flex-col items-center gap-2 rounded-xl border px-3 py-4 text-sm font-medium transition-colors',
            mode === value ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface hover:bg-sunken',
          )}
        >
          <Icon className="size-5" aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}

function AiPanel() {
  const { data, isPending } = useAiStatus();
  if (isPending || !data) return <p className="text-sm text-ink-muted">Checking…</p>;
  const rows: Array<[string, boolean, string]> = [
    [
      'Summaries, tags & categories',
      data.llm.enabled,
      data.llm.enabled ? `${data.llm.provider === 'anthropic' ? 'Claude' : 'Gemini'} (${data.llm.model})` : 'Not set up on this server',
    ],
    [
      'Related items & collection suggestions',
      data.embeddings.enabled,
      data.embeddings.enabled
        ? `${data.vectorSearch === 'atlas' ? 'Atlas Vector Search' : 'In-memory similarity'} · ${data.embeddings.model}`
        : 'Off',
    ],
  ];
  return (
    <ul className="flex flex-col gap-3">
      {rows.map(([label, on, detail]) => (
        <li key={label} className="flex items-start gap-3 rounded-xl border border-line p-3">
          <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', on ? 'bg-success' : 'bg-ink-faint')} aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-medium">
              {label} <span className="sr-only">{on ? '(on)' : '(off)'}</span>
            </p>
            <p className="break-words text-sm text-ink-muted">{detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function PasswordForm() {
  const change = useChangePassword();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordValues>({ resolver: zodResolver(changePasswordSchema) });

  const onSubmit = handleSubmit(({ currentPassword, newPassword }) =>
    change.mutate(
      { currentPassword: currentPassword || undefined, newPassword },
      {
        onSuccess: () => {
          reset({ currentPassword: '', newPassword: '', confirmPassword: '' });
          toast.success('Password updated — other devices were signed out');
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 400 && !Array.isArray(err.details)) {
            setError('currentPassword', { message: err.message });
          } else toast.error(err.message);
        },
      },
    ),
  );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Input
        label="Current password"
        type="password"
        autoComplete="current-password"
        hint="Leave empty if you signed up with Google and haven’t set one."
        error={errors.currentPassword?.message}
        {...register('currentPassword')}
      />
      <Input
        label="New password"
        type="password"
        autoComplete="new-password"
        error={errors.newPassword?.message}
        {...register('newPassword')}
      />
      <Input
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        error={errors.confirmPassword?.message}
        {...register('confirmPassword')}
      />
      <Button type="submit" variant="secondary" loading={change.isPending} className="self-start">
        Update password
      </Button>
    </form>
  );
}

/** Collections that are public or shared with other people, with a link to manage each one. */
function SharingPanel() {
  const { data: collections, isPending, isError, refetch } = useCollections();
  if (isPending) return <p className="text-sm text-ink-muted">Loading…</p>;
  if (isError)
    return (
      <p className="text-sm text-ink-muted">
        Couldn’t load your collections.{' '}
        <button type="button" onClick={() => void refetch()} className="font-medium text-accent underline-offset-4 hover:underline">
          Try again
        </button>
      </p>
    );
  const shared = collections.filter((c) => c.role === 'owner' && (c.isPublic || c.memberCount > 1));
  if (!shared.length) {
    return (
      <p className="text-sm text-ink-muted">
        Nothing is shared yet. Open a collection and choose <span className="font-medium text-ink">Share</span> to invite people or publish a
        read-only page.{' '}
        <Link to="/app/collections" className="font-medium text-accent underline-offset-4 hover:underline">
          Your collections
        </Link>
      </p>
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
      {shared.map((c) => (
        <li key={c.id} className="flex items-center gap-3 px-4 py-3">
          <span className="text-lg" aria-hidden="true">
            {c.emoji ?? '📁'}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{c.name}</p>
            <p className="flex flex-wrap gap-x-3 text-xs text-ink-muted">
              {c.isPublic && (
                <span className="inline-flex items-center gap-1">
                  <Globe className="size-3" aria-hidden="true" /> Public link
                </span>
              )}
              {c.memberCount > 1 && (
                <span className="inline-flex items-center gap-1">
                  <Users className="size-3" aria-hidden="true" /> {c.memberCount - 1} {c.memberCount === 2 ? 'person' : 'people'}
                </span>
              )}
            </p>
          </div>
          <Link to={`/app/collections/${c.id}`} className="text-sm font-medium text-accent underline-offset-4 hover:underline">
            Manage<span className="sr-only"> {c.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function SettingsPage() {
  const { data: user } = useMe();
  const claude = useClaudeEnabled();
  const logoutAll = useLogoutAll();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const sections = availableSections(claude);
  const active = currentSection(hash, sections);

  // A new section starts at the top, with focus on its title for keyboard and screen-reader users.
  useEffect(() => {
    if (!user) return;
    window.scrollTo({ top: 0 });
    if (hash) document.getElementById(`${active}-title`)?.focus({ preventScroll: true });
  }, [active, hash, user]);

  if (!user) return null;

  const open = (id: SettingsSectionId) => navigate({ hash: id }, { replace: true });

  return (
    <PageTransition>
      <h1 className="mb-6 text-3xl font-semibold sm:mb-8 sm:text-4xl">Settings</h1>
      <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
        {/* Left: every section. Phones and tablets get a sideways-scrolling row instead. */}
        <nav aria-label="Settings sections" className="lg:sticky lg:top-24 lg:self-start">
          <ul className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:flex-col lg:gap-4 lg:overflow-visible [&::-webkit-scrollbar]:hidden">
            {/* Grouped under small headings on a computer; one swipeable row of pills on phones. */}
            {groupedSections(sections).map((group) => (
              <li key={group.id} className="contents lg:block">
                <p className="hidden px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-ink-faint lg:block">{group.label}</p>
                <ul className="contents lg:flex lg:flex-col lg:gap-0.5">
                  {group.ids.map((id) => {
                    const Icon = SECTION_ICONS[id];
                    const current = id === active;
                    return (
                      <li key={id} className="shrink-0">
                        <button
                          type="button"
                          onClick={() => open(id)}
                          aria-current={current ? 'page' : undefined}
                          className={cn(
                            'flex min-h-9 w-full items-center gap-3 whitespace-nowrap rounded-lg px-3 py-1.5 text-left text-sm font-medium transition-colors pointer-coarse:min-h-11',
                            'max-lg:rounded-full max-lg:border max-lg:border-line max-lg:bg-surface',
                            current ? 'bg-accent-soft text-accent max-lg:border-accent' : 'text-ink-muted hover:bg-sunken hover:text-ink',
                          )}
                        >
                          <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                          {SETTINGS_SECTIONS.find((s) => s.id === id)!.label}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </nav>

        {/* Right: the open section. */}
        <div className="min-w-0">
          {active === 'profile' && (
            <Section id="profile">
              <ProfileForm user={user} />
            </Section>
          )}
          {active === 'appearance' && (
            <Section id="appearance">
              <ThemePicker />
            </Section>
          )}
          {active === 'ai' && (
            <Section id="ai">
              <AiConsent user={user} />
              <AiUsagePanel />
              <AiPanel />
            </Section>
          )}
          {active === 'digest' && (
            <Section id="digest">
              <DigestPanel user={user} />
            </Section>
          )}
          {active === 'app' && (
            <Section id="app">
              <InstallPanel />
            </Section>
          )}
          {active === 'browser' && (
            <Section id="browser">
              <BrowserSavePanel />
            </Section>
          )}
          {active === 'offline' && (
            <Section id="offline">
              <OfflineSettings />
            </Section>
          )}
          {active === 'import' && (
            <Section id="import">
              <h3 className="mb-3 font-sans text-base font-semibold">Import</h3>
              <ImportPanel />
              <h3 className="mb-3 mt-10 border-t border-line pt-8 font-sans text-base font-semibold">Export</h3>
              <ExportPanel />
            </Section>
          )}
          {active === 'sharing' && (
            <Section id="sharing">
              <SharingPanel />
            </Section>
          )}
          {active === 'privacy' && (
            <Section id="privacy">
              <PrivacyPanel />
            </Section>
          )}
          {active === 'security' && (
            <Section id="security">
              <PasswordForm />
              <div className="mt-8 rounded-xl border border-line p-4">
                <p className="text-sm font-medium">Sign out of all devices</p>
                <p className="mt-1 text-sm text-ink-muted">Ends every session, including this one.</p>
                <Button variant="danger" size="sm" className="mt-3" loading={logoutAll.isPending} onClick={() => logoutAll.mutate()}>
                  Sign out everywhere
                </Button>
              </div>
            </Section>
          )}
        </div>
      </div>
    </PageTransition>
  );
}

function InstallPanel() {
  const { installEvent, installed } = usePwaStore();
  if (installed) {
    return (
      <p className="flex items-center gap-2 text-sm text-ink-muted">
        <Smartphone className="size-4" aria-hidden="true" /> KeepWise is installed on this device.
      </p>
    );
  }
  if (installEvent) {
    return (
      <Button onClick={() => void promptInstall()}>
        <Download className="size-4" aria-hidden="true" /> Install app
      </Button>
    );
  }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return (
    <p className="text-sm text-ink-muted">
      {ios
        ? 'In Safari, tap Share → “Add to Home Screen”. (iOS doesn’t let web apps appear in the Share menu yet, so copy a link and paste it into KeepWise.)'
        : 'Use your browser’s menu → “Install app” (or “Add to Home screen” on Android). Once installed, KeepWise appears in the Share menu.'}
    </p>
  );
}

/** "AI used today: X of Y", per user, resetting at midnight in their time zone. */
function AiUsagePanel() {
  const claude = useClaudeEnabled();
  const { data } = useAiUsage(claude);
  if (!claude || !data) return null;
  const rows: Array<[string, AiUsageToday['summaries']]> = [['Summaries', data.summaries]];
  return (
    <div className="mb-5 rounded-xl border border-line p-4">
      <p className="text-sm font-medium">AI used today</p>
      <dl className="mt-3 flex flex-col gap-3">
        {rows.map(([label, count]) => (
          <div key={label}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <dt className="text-ink-muted">{label}</dt>
              <dd className="font-medium tabular-nums">{usageText(count)}</dd>
            </div>
            {count.limit > 0 && (
              <div
                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken"
                role="progressbar"
                aria-label={`${label} used today`}
                aria-valuemin={0}
                aria-valuemax={count.limit}
                aria-valuenow={Math.min(count.used, count.limit)}
              >
                <div className={cn('h-full rounded-full', count.blocked ? 'bg-danger' : 'bg-accent')} style={{ width: `${usagePercent(count)}%` }} />
              </div>
            )}
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-ink-muted">
        Resets {resetPhrase(data.resetsAt)}, in your time zone. Past the limit, new saves are kept and searchable; their summaries are written after the reset.
        {data.summaries.reason === 'global' && ' KeepWise has reached its shared daily AI allowance.'}
      </p>
    </div>
  );
}

/** Per-account AI consent: off = nothing is sent to the AI provider or embedded. */
function AiConsent({ user }: { user: User }) {
  const update = useUpdateMe();
  const { data: ai } = useAiStatus();
  const claude = ai?.llm.enabled ?? false;
  const qc = useQueryClient();
  const [confirmWipe, setConfirmWipe] = useState(false);
  const wipe = useMutation({
    mutationFn: () => api<{ items: number }>('/users/me/ai-data/delete', { method: 'POST' }),
    onSuccess: (r) => {
      toast.success(`Removed AI data from ${r.items} ${r.items === 1 ? 'item' : 'items'}`);
      setConfirmWipe(false);
      void invalidateLibrary(qc);
    },
    onError: (err) => toast.error(err.message),
  });
  const on = user.preferences.aiEnabled;

  return (
    <div className="mb-5 flex flex-col gap-3 rounded-xl border border-line p-4">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="mt-0.5 size-5 shrink-0 accent-[var(--kw-accent)]"
          checked={on}
          disabled={update.isPending}
          onChange={(e) =>
            update.mutate(
              { preferences: { aiEnabled: e.target.checked } },
              {
                onSuccess: () => toast.success(e.target.checked ? 'AI turned on for new saves' : 'AI turned off — nothing more will be sent to AI'),
                onError: (err) => toast.error(err.message),
              },
            )
          }
        />
        <span className="text-sm">
          <span className="font-medium">Use AI on my library</span>
          <span className="mt-0.5 block text-ink-muted">
            {claude
              ? `Sends the text of your saves to ${ai?.llm.provider === 'anthropic' ? 'Claude (Anthropic)' : 'Gemini (Google)'} for summaries and tags. When off, nothing is sent. Private notes are never sent.`
              : 'No AI model is set up on this server, so nothing is sent to any AI provider. This only controls related items and collection suggestions, which run on the KeepWise server itself.'}
          </span>
        </span>
      </label>
      <Button variant="secondary" size="sm" className="h-10 self-start" onClick={() => setConfirmWipe(true)}>
        <Trash2 className="size-4" aria-hidden="true" /> Delete AI summaries & embeddings
      </Button>
      <ConfirmDialog
        open={confirmWipe}
        onClose={() => setConfirmWipe(false)}
        title="Delete AI data?"
        message="Removes AI summaries, categories, suggestions and similarity vectors from all your items. Your items, notes and tags stay."
        confirmLabel="Delete AI data"
        danger
        loading={wipe.isPending}
        onConfirm={() => wipe.mutate()}
      />
    </div>
  );
}

interface AccessEntry {
  id: string;
  action: string;
  by: string;
  reason: string | null;
  createdAt: string;
}

const ACTION_LABELS: Record<string, string> = {
  'admin.user.disable': 'Account suspended',
  'admin.user.enable': 'Account restored',
  'role.admin.granted': 'Given admin role',
  'role.admin.revoked': 'Admin role removed',
};

function PrivacyPanel() {
  const { data: entries, isPending } = useQuery({
    queryKey: ['access-log'],
    queryFn: () => api<{ entries: AccessEntry[] }>('/users/me/access-log').then((r) => r.entries),
  });
  const [deleting, setDeleting] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="flex items-center gap-2 text-sm font-medium">
          <ShieldCheck className="size-4 text-success" aria-hidden="true" /> Access to your account
        </p>
        {isPending ? (
          <p className="mt-2 text-sm text-ink-muted">Loading…</p>
        ) : entries?.length ? (
          <ul className="mt-2 flex flex-col divide-y divide-line rounded-xl border border-line text-sm">
            {entries.map((e) => (
              <li key={e.id} className="p-3">
                <p className="font-medium">{ACTION_LABELS[e.action] ?? e.action}</p>
                <p className="text-ink-muted">
                  {e.by} · {formatDate(e.createdAt)}
                  {e.reason ? ` · “${e.reason}”` : ''}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-ink-muted">No administrator has accessed or changed your account.</p>
        )}
        <p className="mt-2 text-xs text-ink-faint">
          Administrators only ever see totals across all users, never your saves. Read the{' '}
          <Link to="/privacy" className="text-accent hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </div>

      <div className="rounded-xl border border-danger/40 p-4">
        <p className="text-sm font-medium">Delete account</p>
        <p className="mt-1 text-sm text-ink-muted">
          Permanently deletes your items, notes, uploaded files, similarity vectors, highlights, collections you own, rules and tags. Export first if you want a
          copy.
        </p>
        <Button variant="danger" size="sm" className="mt-3" onClick={() => setDeleting(true)}>
          Delete my account…
        </Button>
      </div>
      <DeleteAccountDialog open={deleting} onClose={() => setDeleting(false)} />
    </div>
  );
}

function DeleteAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const del = useMutation({
    mutationFn: () =>
      api<{ deleted: boolean }>('/users/me', {
        method: 'DELETE',
        body: secret === 'DELETE' ? { confirm: 'DELETE' } : { password: secret },
      }),
    onSuccess: async () => {
      qc.clear();
      await clearOfflineData();
      // Full reload so no cached data from the deleted account survives in memory.
      window.location.replace('/?deleted=1');
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Something went wrong'),
  });

  return (
    <Dialog open={open} onClose={onClose} title="Delete your account?" description="This can’t be undone.">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          if (secret) del.mutate();
        }}
      >
        <Input
          label="Your password"
          type="password"
          autoComplete="current-password"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          hint="Signed up with Google and never set a password? Type DELETE instead."
          error={error ?? undefined}
        />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" loading={del.isPending} disabled={!secret}>
            Delete everything
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function DigestPanel({ user }: { user: User }) {
  const update = useUpdateMe();
  const send = useMutation({
    mutationFn: () => api<{ sent: boolean }>('/digest/send', { method: 'POST' }),
    onSuccess: (r) => (r.sent ? toast.success(`Sent to ${user.email}`) : toast.message('Email isn’t configured on this server yet (SMTP).')),
    onError: (err) => toast.error(err.message),
  });
  const save = (preferences: Partial<User['preferences']>) =>
    update.mutate({ preferences }, { onSuccess: () => toast.success('Digest settings saved'), onError: (err) => toast.error(err.message) });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="flex flex-col gap-4">
      <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          className="size-5 accent-[var(--kw-accent)]"
          checked={user.preferences.digestEnabled}
          disabled={update.isPending}
          onChange={(e) => save({ digestEnabled: e.target.checked, ...(tz && tz !== user.preferences.timezone ? { timezone: tz } : {}) })}
        />
        Email me a weekly digest
      </label>
      {user.preferences.digestEnabled && (
        <>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Send it on</span>
            <select
              className="h-11 rounded-lg border border-line bg-surface px-3 sm:w-48"
              value={user.preferences.digestDay}
              onChange={(e) => save({ digestDay: Number(e.target.value), ...(tz ? { timezone: tz } : {}) })}
            >
              {DAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
            <span className="text-xs text-ink-muted">Arrives after 8am ({user.preferences.timezone}).</span>
          </label>
          <Button variant="secondary" size="sm" className="h-10 self-start" loading={send.isPending} onClick={() => send.mutate()}>
            Send me this week’s digest now
          </Button>
        </>
      )}
    </div>
  );
}
