import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Input } from '@/components/ui/Input';
import { Button, buttonClasses } from '@/components/ui/Button';
import { resetPassword } from './api';
import { meKey } from './hooks';
import { resetPasswordSchema, type ResetPasswordValues } from './schemas';

// Kept outside React so a second read (StrictMode runs initializers twice) still finds it.
let capturedToken: string | null = null;

/** Takes the token from #token=…, then removes it from the address bar and history. */
function takeToken(): string | null {
  const fromHash = new URLSearchParams(window.location.hash.slice(1)).get('token');
  if (fromHash) {
    capturedToken = fromHash;
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }
  return capturedToken;
}

/** Step 2 of a reset: the page the emailed link opens. */
export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [token] = useState(takeToken);
  const [linkError, setLinkError] = useState<string | null>(token ? null : 'This reset link is incomplete. Open it again from the email, or ask for a new one.');

  const reset = useMutation({ mutationFn: (password: string) => resetPassword(token!, password) });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordValues>({ resolver: zodResolver(resetPasswordSchema) });

  const onSubmit = handleSubmit(({ password }) =>
    reset.mutate(password, {
      onSuccess: () => {
        // The server signed out every session, this browser's included.
        qc.setQueryData(meKey, null);
        toast.success('Password changed. Sign in with your new password.');
        navigate('/login', { replace: true });
      },
      onError: (err) => {
        if (/invalid or has expired/i.test(err.message)) setLinkError(err.message);
        else toast.error(err.message);
      },
    }),
  );

  if (linkError) {
    return (
      <AuthLayout title="Link not valid" subtitle="Reset links work once and expire after 30 minutes.">
        <p role="alert" className="text-sm text-ink-muted">
          {linkError}
        </p>
        <Link to="/forgot-password" className={buttonClasses('primary', 'lg', 'w-full')}>
          Send a new link
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password" subtitle="You’ll be signed out everywhere, then you can sign in again.">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Input
          label="New password"
          type="password"
          autoComplete="new-password"
          autoFocus
          hint="At least 8 characters, with a letter and a number."
          error={errors.password?.message}
          {...register('password')}
        />
        <Input label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
        <Button type="submit" size="lg" loading={reset.isPending} className="mt-2 w-full">
          Save new password
        </Button>
      </form>
    </AuthLayout>
  );
}
