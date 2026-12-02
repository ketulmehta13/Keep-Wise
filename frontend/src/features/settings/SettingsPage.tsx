import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Download, Moon, Smartphone, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { PageTransition } from '@/components/layout/PageTransition';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { ApiError } from '@/lib/api';
import { useThemeStore } from '@/stores/theme.store';
import { useAiStatus } from '@/features/search/hooks';
import { ExportPanel, ImportPanel } from '@/features/transfer/ImportExportPanel';
import { promptInstall, usePwaStore } from '@/lib/pwa';
import { useChangePassword, useLogoutAll, useMe, useUpdateMe } from '@/features/auth/hooks';
import {
  changePasswordSchema,
  profileSchema,
  type ChangePasswordValues,
  type ProfileValues,
} from '@/features/auth/schemas';
import type { ThemeMode, User } from '@/types/api';

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="grid gap-6 border-b border-line py-8 first:pt-0 last:border-0 md:grid-cols-[220px_1fr]">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-ink-muted">{description}</p>
      </div>
      <div className="max-w-md">{children}</div>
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
      data.llm.enabled ? `Claude (${data.llm.model})` : 'Off — add ANTHROPIC_API_KEY on the server to enable',
    ],
    [
      'Search by meaning',
      data.embeddings.enabled,
      data.embeddings.enabled
        ? `${data.vectorSearch === 'atlas' ? 'Atlas Vector Search' : 'In-memory similarity'} · ${data.embeddings.model}`
        : 'Off — keyword search only',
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

export default function SettingsPage() {
  const { data: user } = useMe();
  const logoutAll = useLogoutAll();
  if (!user) return null;

  return (
    <PageTransition>
      <h1 className="mb-8 text-3xl font-semibold sm:text-4xl">Settings</h1>
      <Section title="Profile" description="How you appear to people you share collections with.">
        <ProfileForm user={user} />
      </Section>
      <Section title="Appearance" description="Paper by day, ink by night.">
        <ThemePicker />
      </Section>
      <Section title="AI" description="What happens to your saves after they’re processed.">
        <AiPanel />
      </Section>
      <Section title="App" description="Install KeepWise for one-tap saving from your phone’s Share menu.">
        <InstallPanel />
      </Section>
      <Section title="Import" description="Bring in bookmarks and saves from other apps.">
        <ImportPanel />
      </Section>
      <Section title="Export" description="Your data is yours — download it any time.">
        <ExportPanel />
      </Section>
      <Section title="Security" description="Change your password or sign out everywhere.">
        <PasswordForm />
        <div className="mt-8 rounded-xl border border-line p-4">
          <p className="text-sm font-medium">Sign out of all devices</p>
          <p className="mt-1 text-sm text-ink-muted">Ends every session, including this one.</p>
          <Button variant="danger" size="sm" className="mt-3" loading={logoutAll.isPending} onClick={() => logoutAll.mutate()}>
            Sign out everywhere
          </Button>
        </div>
      </Section>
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
