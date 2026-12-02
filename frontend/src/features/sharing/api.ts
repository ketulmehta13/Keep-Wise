import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Collection } from '@/features/collections/types';

export type ShareRole = 'editor' | 'viewer';

export interface Sharing {
  role: 'owner' | 'editor' | 'viewer';
  members: Array<{ userId: string; name: string; email: string; avatarUrl: string | null; role: 'owner' | ShareRole; isYou: boolean }>;
  invites: Array<{ id: string; email: string; role: ShareRole; expiresAt: string }>;
  inviteLink: { enabled: boolean; role: ShareRole } | null;
  isPublic: boolean;
  publicUrl: string | null;
}

export interface InvitePreview {
  collection: { name: string; emoji: string | null; color: string | null; description: string; itemCount: number };
  role: ShareRole;
  invitedBy: string | null;
  email: string | null;
}

export interface PublicCollection {
  collection: { name: string; description: string; emoji: string | null; color: string | null; ownerName: string; updatedAt: string };
  items: Array<{
    id: string;
    title: string;
    url: string | null;
    type: string;
    summary: string | null;
    tags: string[];
    siteName: string | null;
    coverImage: string | null;
    favicon: string | null;
    youtubeId: string | null;
    createdAt: string;
  }>;
}

const base = (id: string) => `/collections/${id}`;

export function useSharing(collectionId: string, enabled = true) {
  return useQuery({ queryKey: ['sharing', collectionId], queryFn: () => api<Sharing>(`${base(collectionId)}/sharing`), enabled });
}

/** All sharing mutations refresh the sharing panel and collection lists. */
export function useSharingActions(collectionId: string) {
  const qc = useQueryClient();
  const onSettled = () =>
    Promise.all([qc.invalidateQueries({ queryKey: ['sharing', collectionId] }), qc.invalidateQueries({ queryKey: ['collections'] })]);
  return {
    invite: useMutation({
      mutationFn: (v: { email: string; role: ShareRole }) => api<{ emailed: boolean; url: string }>(`${base(collectionId)}/invites`, { method: 'POST', body: v }),
      onSettled,
    }),
    revoke: useMutation({ mutationFn: (inviteId: string) => api<void>(`${base(collectionId)}/invites/${inviteId}`, { method: 'DELETE' }), onSettled }),
    link: useMutation({
      mutationFn: (v: { enabled: boolean; role: ShareRole }) => api<{ enabled: boolean; url: string | null }>(`${base(collectionId)}/invite-link`, { method: 'PUT', body: v }),
      onSettled,
    }),
    role: useMutation({
      mutationFn: (v: { userId: string; role: ShareRole }) => api<void>(`${base(collectionId)}/members/${v.userId}`, { method: 'PATCH', body: { role: v.role } }),
      onSettled,
    }),
    remove: useMutation({ mutationFn: (userId: string) => api<void>(`${base(collectionId)}/members/${userId}`, { method: 'DELETE' }), onSettled }),
    publish: useMutation({
      mutationFn: (isPublic: boolean) => api<{ isPublic: boolean; publicUrl: string | null }>(`${base(collectionId)}/public`, { method: 'PUT', body: { isPublic } }),
      onSettled,
    }),
  };
}

export const getInvite = (token: string) => api<InvitePreview>(`/invites/${token}`);
export const acceptInvite = (token: string) =>
  api<{ collection: Collection }>(`/invites/${token}/accept`, { method: 'POST' }).then((r) => r.collection);
export const getPublicCollection = (slug: string) => api<PublicCollection>(`/public/collections/${slug}`);
export const reportCollection = (slug: string, reason: string, details: string) =>
  api<{ ok: true }>(`/public/collections/${slug}/report`, { method: 'POST', body: { reason, details } });

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
