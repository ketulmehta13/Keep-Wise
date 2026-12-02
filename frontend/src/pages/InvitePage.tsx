import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { useMe } from '@/features/auth/hooks';
import { acceptInvite, getInvite } from '@/features/sharing/api';

export default function InvitePage() {
  const { token = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: user, isPending: userPending } = useMe();
  const preview = useQuery({ queryKey: ['invite', token], queryFn: () => getInvite(token), retry: false });
  const accept = useMutation({
    mutationFn: () => acceptInvite(token),
    onSuccess: async (collection) => {
      await qc.invalidateQueries({ queryKey: ['collections'] });
      toast.success(`You joined “${collection.name}”`);
      navigate(`/app/collections/${collection.id}`, { replace: true });
    },
    onError: (err) => toast.error(err.message),
  });

  if (preview.isPending || userPending) {
    return (
      <AuthLayout title="Invitation" subtitle="Loading…">
        <Skeleton className="h-24 w-full" />
      </AuthLayout>
    );
  }
  if (preview.isError) {
    return (
      <AuthLayout title="Invite not available" subtitle={preview.error.message}>
        <Link to="/" className={buttonClasses('secondary', 'lg', 'w-full')}>
          Go to KeepWise
        </Link>
      </AuthLayout>
    );
  }

  const { collection, role, invitedBy, email } = preview.data;
  const from = { from: location.pathname };
  return (
    <AuthLayout title="You’re invited" subtitle={`${invitedBy ?? 'Someone'} wants to share a collection with you.`}>
      <div className="flex items-center gap-4 rounded-xl border border-line bg-sunken p-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-surface text-2xl" aria-hidden="true">
          {collection.emoji ?? <Users className="size-6 text-accent" />}
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-semibold">{collection.name}</p>
          <p className="text-sm text-ink-muted">
            {collection.itemCount} items · you’ll be able to {role === 'editor' ? 'add and edit' : 'view'}
          </p>
        </div>
      </div>
      {email && <p className="text-sm text-ink-muted">This invite is for {email}.</p>}
      {user ? (
        <Button size="lg" className="w-full" loading={accept.isPending} onClick={() => accept.mutate()}>
          Join collection
        </Button>
      ) : (
        <div className="flex flex-col gap-2">
          <Link to="/register" state={from} className={buttonClasses('primary', 'lg', 'w-full')}>
            Create an account to join
          </Link>
          <Link to="/login" state={from} className={buttonClasses('secondary', 'lg', 'w-full')}>
            I already have an account
          </Link>
        </div>
      )}
    </AuthLayout>
  );
}
