import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { Copy, ExternalLink, Globe, Link2, LogOut, Mail, X } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Skeleton } from '@/components/ui/Skeleton';
import { copyText, useSharing, useSharingActions, type ShareRole } from './api';

const copy = async (text: string, what: string) => {
  if (await copyText(text)) toast.success(`${what} copied`);
  else toast.error('Couldn’t copy — select the link and copy it manually');
};

function Block({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-4 first:border-0 first:pt-0">
      <h3 className="flex items-center gap-2 font-sans text-sm font-semibold">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

function CopyField({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex gap-2">
      <input readOnly value={value} aria-label={label} onFocus={(e) => e.currentTarget.select()} className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-sunken px-3 text-sm text-ink-muted" />
      <Button variant="secondary" size="sm" className="h-10 shrink-0" onClick={() => copy(value, label)}>
        <Copy className="size-4" aria-hidden="true" /> Copy
      </Button>
    </div>
  );
}

export function ShareDialog({ open, onClose, collectionId, name }: { open: boolean; onClose: () => void; collectionId: string; name: string }) {
  return (
    <Dialog open={open} onClose={onClose} title={`Share “${name}”`} className="sm:max-w-lg">
      <ShareBody collectionId={collectionId} onClose={onClose} />
    </Dialog>
  );
}

function ShareBody({ collectionId, onClose }: { collectionId: string; onClose: () => void }) {
  const navigate = useNavigate();
  const { data, isPending, isError, error } = useSharing(collectionId);
  const actions = useSharingActions(collectionId);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<ShareRole>('viewer');
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [linkUrl, setLinkUrl] = useState<string | null>(null);

  if (isPending) return <Skeleton className="h-48 w-full" />;
  if (isError) return <p className="text-sm text-danger">{error.message}</p>;
  const isOwner = data.role === 'owner';
  const fail = (err: Error) => toast.error(err.message);

  const invite = (e: FormEvent) => {
    e.preventDefault();
    actions.invite.mutate(
      { email: email.trim(), role },
      {
        onSuccess: (r) => {
          setEmail('');
          if (r.emailed) toast.success('Invite sent');
          else setInviteUrl(r.url);
        },
        onError: fail,
      },
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {isOwner && (
        <Block icon={<Mail className="size-4 text-accent" aria-hidden="true" />} title="Invite by email">
          <form onSubmit={invite} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <Input label="Email address" hideLabel type="email" required placeholder="friend@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <Select label="Role" hideLabel value={role} onChange={(e) => setRole(e.target.value as ShareRole)} className="sm:w-32">
              <option value="viewer">Can view</option>
              <option value="editor">Can edit</option>
            </Select>
            <Button type="submit" loading={actions.invite.isPending} className="h-11">
              Invite
            </Button>
          </form>
          {inviteUrl && (
            <div className="flex flex-col gap-1.5 rounded-xl bg-accent-soft p-3">
              <p className="text-xs text-accent">Email isn’t set up on this server — send this personal link yourself (valid 7 days):</p>
              <CopyField value={inviteUrl} label="Invite link" />
            </div>
          )}
          {data.invites.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm">
              {data.invites.map((i) => (
                <li key={i.id} className="flex items-center gap-2 text-ink-muted">
                  <span className="min-w-0 flex-1 truncate">
                    {i.email} · pending · {i.role}
                  </span>
                  <button type="button" onClick={() => actions.revoke.mutate(i.id, { onError: fail })} className="grid size-9 place-items-center rounded-lg pointer-coarse:size-11 hover:bg-sunken" aria-label={`Revoke invite for ${i.email}`}>
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Block>
      )}

      {isOwner && data.inviteLink && (
        <Block icon={<Link2 className="size-4 text-accent" aria-hidden="true" />} title="Invite link">
          <p className="text-sm text-ink-muted">Anyone with the link can join as a {data.inviteLink.role}. Creating a new link turns off the old one.</p>
          {linkUrl && data.inviteLink.enabled && <CopyField value={linkUrl} label="Invite link" />}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="h-10"
              loading={actions.link.isPending}
              onClick={() => actions.link.mutate({ enabled: true, role: data.inviteLink!.role }, { onSuccess: (r) => setLinkUrl(r.url), onError: fail })}
            >
              {data.inviteLink.enabled ? 'Create new link' : 'Create link'}
            </Button>
            {data.inviteLink.enabled && (
              <Button variant="ghost" size="sm" className="h-10" onClick={() => actions.link.mutate({ enabled: false, role: 'viewer' }, { onSuccess: () => setLinkUrl(null), onError: fail })}>
                Turn off
              </Button>
            )}
          </div>
        </Block>
      )}

      <Block icon={null} title={`People (${data.members.length})`}>
        <ul className="flex flex-col gap-2">
          {data.members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3">
              <Avatar name={m.name} src={m.avatarUrl} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {m.name} {m.isYou && <span className="text-ink-muted">(you)</span>}
                </p>
                <p className="truncate text-xs text-ink-muted">{m.email}</p>
              </div>
              {m.role === 'owner' ? (
                <span className="text-xs font-medium text-ink-muted">Owner</span>
              ) : isOwner ? (
                <div className="flex items-center gap-1">
                  <Select label={`Role for ${m.name}`} hideLabel size="sm" value={m.role} onChange={(e) => actions.role.mutate({ userId: m.userId, role: e.target.value as ShareRole }, { onError: fail })} className="w-28">
                    <option value="viewer">Viewer</option>
                    <option value="editor">Editor</option>
                  </Select>
                  <button type="button" onClick={() => actions.remove.mutate(m.userId, { onError: fail })} className="grid size-9 place-items-center rounded-lg pointer-coarse:size-11 text-ink-muted hover:bg-danger/10 hover:text-danger" aria-label={`Remove ${m.name}`}>
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>
              ) : m.isYou ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 text-danger hover:text-danger"
                  onClick={() =>
                    actions.remove.mutate(m.userId, {
                      onSuccess: () => {
                        toast.success('You left the collection');
                        onClose();
                        navigate('/app', { replace: true });
                      },
                      onError: fail,
                    })
                  }
                >
                  <LogOut className="size-4" aria-hidden="true" /> Leave
                </Button>
              ) : (
                <span className="text-xs capitalize text-ink-muted">{m.role}</span>
              )}
            </li>
          ))}
        </ul>
      </Block>

      {isOwner && (
        <Block icon={<Globe className="size-4 text-accent" aria-hidden="true" />} title="Public page">
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-5 accent-accent"
              checked={data.isPublic}
              onChange={(e) => actions.publish.mutate(e.target.checked, { onError: fail })}
            />
            <span>
              Anyone with the link can view titles, links and summaries — never your notes or full text.
            </span>
          </label>
          {data.isPublic && data.publicUrl && (
            <div className="flex flex-col gap-2">
              <CopyField value={data.publicUrl} label="Public link" />
              <a href={data.publicUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses('ghost', 'sm', 'h-9 self-start')}>
                <ExternalLink className="size-4" aria-hidden="true" /> Open public page
              </a>
            </div>
          )}
        </Block>
      )}
    </div>
  );
}
