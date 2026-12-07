import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { ApiError } from '@/lib/api';
import { useOnline } from '@/lib/offline/sync';
import { GoogleButton } from './GoogleButton';
import { OfflineAuthNotice } from './OfflineAuthNotice';
import { useRegister } from './hooks';
import { registerSchema, type RegisterValues } from './schemas';

export default function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const registerUser = useRegister();
  const online = useOnline();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterValues>({ resolver: zodResolver(registerSchema) });

  const onSubmit = handleSubmit((values) =>
    registerUser.mutate(values, {
      onSuccess: () => {
        toast.success('Your library is ready');
        navigate((location.state as { from?: string } | null)?.from ?? '/app', { replace: true });
      },
      onError: (err) => {
        if (err instanceof ApiError) {
          if (err.status === 409) return setError('email', { message: err.message });
          const fields = err.fieldErrors;
          for (const key of ['name', 'email', 'password'] as const) {
            if (fields[key]) setError(key, { message: fields[key] });
          }
          if (Object.keys(fields).length) return;
        }
        toast.error(err.message);
      },
    }),
  );

  return (
    <AuthLayout title="Start your library" subtitle="Save anything. Find it again in seconds.">
      <OfflineAuthNotice action="Creating an account" />
      <GoogleButton />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Input label="Name" autoComplete="name" autoFocus error={errors.name?.message} {...register('name')} />
        <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <Input
          label="Password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters, with a letter and a number."
          error={errors.password?.message}
          {...register('password')}
        />
        <Button type="submit" size="lg" loading={registerUser.isPending} disabled={!online} className="mt-2 w-full">
          Create account
        </Button>
        <p className="text-center text-xs text-ink-muted">
          By creating an account you agree to how we handle your data in the{' '}
          <Link to="/privacy" className="font-medium text-accent hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </form>
      <p className="text-center text-sm text-ink-muted">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
