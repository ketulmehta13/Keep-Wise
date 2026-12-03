import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router';
import { MailCheck } from 'lucide-react';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { forgotPassword } from './api';
import { useProviders } from './hooks';
import { forgotPasswordSchema, type ForgotPasswordValues } from './schemas';

/** Step 1 of a reset: ask for the email. The answer is the same whether or not it has an account. */
export default function ForgotPasswordPage() {
  const location = useLocation();
  const { data: providers } = useProviders();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const prefill = (location.state as { email?: string } | null)?.email ?? '';

  const request = useMutation({ mutationFn: (email: string) => forgotPassword(email) });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordValues>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: prefill } });

  const onSubmit = handleSubmit(({ email }) =>
    request.mutate(email, { onSuccess: () => setSentTo(email), onError: (err) => toast.error(err.message) }),
  );

  if (providers && providers.passwordReset === false) {
    return (
      <AuthLayout title="Forgot your password?" subtitle="Reset by email isn’t set up yet.">
        <p className="text-sm text-ink-muted">
          This KeepWise server can’t send email yet, so password reset links aren’t available. Ask the site administrator to reset your password.
        </p>
        <BackToLogin />
      </AuthLayout>
    );
  }

  if (sentTo) {
    return (
      <AuthLayout title="Check your email" subtitle="A reset link is on its way.">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
            <MailCheck className="size-6" aria-hidden="true" />
          </span>
          <p className="text-sm text-ink-muted" role="status">
            If <strong className="text-ink">{sentTo}</strong> has a KeepWise account, we’ve sent it a link to choose a new password. The link works once and
            expires in 30 minutes.
          </p>
          <p className="text-xs text-ink-muted">Nothing arrived? Check your spam folder, or try again in a minute.</p>
        </div>
        <Button variant="secondary" onClick={() => setSentTo(null)}>
          Use a different email
        </Button>
        <BackToLogin />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Forgot your password?" subtitle="We’ll email you a link to choose a new one.">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Input label="Email" type="email" autoComplete="email" autoFocus error={errors.email?.message} {...register('email')} />
        <Button type="submit" size="lg" loading={request.isPending} className="mt-2 w-full">
          Send reset link
        </Button>
      </form>
      <BackToLogin />
    </AuthLayout>
  );
}

function BackToLogin() {
  return (
    <p className="text-center text-sm text-ink-muted">
      Remembered it?{' '}
      <Link to="/login" className="font-medium text-accent hover:underline">
        Back to sign in
      </Link>
    </p>
  );
}
