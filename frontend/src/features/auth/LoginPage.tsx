import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { ApiError } from '@/lib/api';
import { useOnline } from '@/lib/offline/sync';
import { GoogleButton } from './GoogleButton';
import { OfflineAuthNotice } from './OfflineAuthNotice';
import { useLogin } from './hooks';
import { loginSchema, type LoginValues } from './schemas';

const OAUTH_ERRORS: Record<string, string> = {
  oauth_cancelled: 'Google sign-in was cancelled.',
  oauth_state: 'Sign-in expired. Please try again.',
  oauth_failed: 'Google sign-in failed. Please try again.',
  account_disabled: 'This account has been disabled.',
  google_disabled: 'Google sign-in is not available.',
};

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const login = useLogin();
  const online = useOnline();
  const from = (location.state as { from?: string } | null)?.from ?? '/app';
  const oauthError = params.get('error');

  const {
    register,
    handleSubmit,
    setError,
    getValues,
    formState: { errors },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  const onSubmit = handleSubmit((values) =>
    login.mutate(values, {
      onSuccess: (user) => {
        toast.success(`Welcome back, ${user.name.split(' ')[0]}`);
        navigate(from, { replace: true });
      },
      onError: (err) => {
        if (err instanceof ApiError && err.status === 401) {
          setError('password', { message: err.message });
        } else {
          toast.error(err.message);
        }
      },
    }),
  );

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to your library.">
      {oauthError && (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          {OAUTH_ERRORS[oauthError] ?? 'Sign-in failed. Please try again.'}
        </p>
      )}
      <OfflineAuthNotice action="Signing in" />
      <GoogleButton />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Input label="Email" type="email" autoComplete="email" autoFocus error={errors.email?.message} {...register('email')} />
        <Input
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <Link
          to="/forgot-password"
          // Carry over whatever email was typed (read at click time: the form doesn't re-render on input).
          onClick={(e) => {
            e.preventDefault();
            navigate('/forgot-password', { state: { email: getValues('email') } });
          }}
          className="-mt-2 self-end text-sm font-medium text-accent hover:underline"
        >
          Forgot password?
        </Link>
        <Button type="submit" size="lg" loading={login.isPending} disabled={!online} className="mt-2 w-full">
          Sign in
        </Button>
      </form>
      <p className="text-center text-sm text-ink-muted">
        New to KeepWise?{' '}
        <Link to="/register" className="font-medium text-accent hover:underline">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
