import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Monitor, Moon, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { PageTransition } from '@/components/layout/PageTransition';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { ApiError } from '@/lib/api';
import { useThemeStore } from '@/stores/theme.store';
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
  { value: 'system', label: 'System', icon: Monitor },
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
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-3">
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
      <Section title="Appearance" description="Paper by day, ink by night — or follow your system.">
        <ThemePicker />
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
