import crypto from 'node:crypto';
import { CollectionModel, type CollectionDoc } from './collection.model';
import { requireCollectionRole, roleOf } from './access';
import { toCollectionDTO } from './collections.service';
import { ReportModel, REPORT_REASONS } from './report.model';
import { UserModel } from '../users/user.model';
import { ItemModel } from '../items/item.model';
import { hashToken } from '../auth/tokens';
import { logActivity } from '../activity/activity.service';
import { inviteEmail, sendEmail } from '../../services/email';
import { emitCollectionChanged, joinCollection, leaveCollection } from '../../realtime';
import { ApiError } from '../../utils/ApiError';
import { env } from '../../config/env';
import { toObjectId } from '../../utils/objectId';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
type ShareRole = 'editor' | 'viewer';

const newToken = () => crypto.randomBytes(24).toString('base64url');
const inviteUrl = (token: string) => `${env.CLIENT_URL}/invite/${token}`;
const publicUrl = (slug: string) => `${env.CLIENT_URL}/c/${slug}`;

function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'collection'}-${crypto.randomBytes(3).toString('hex')}`;
}

/** Members, pending invites and link/public settings (owner sees invites and settings). */
export async function getSharing(userId: string, collectionId: string) {
  const { collection, role } = await requireCollectionRole(collectionId, userId, 'viewer');
  const users = await UserModel.find({ _id: { $in: collection.members.map((m) => m.userId) } }, { name: 1, email: 1, avatarUrl: 1 }).lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const isOwner = role === 'owner';
  const now = new Date();
  return {
    role,
    members: collection.members.map((m) => {
      const u = byId.get(String(m.userId));
      return { userId: String(m.userId), name: u?.name ?? 'Unknown', email: u?.email ?? '', avatarUrl: u?.avatarUrl ?? null, role: m.role, isYou: String(m.userId) === userId };
    }),
    invites: isOwner
      ? collection.invites.filter((i) => i.expiresAt > now).map((i) => ({ id: String(i._id), email: i.email, role: i.role, expiresAt: i.expiresAt }))
      : [],
    inviteLink: isOwner ? { enabled: Boolean(collection.inviteLink?.enabled), role: collection.inviteLink?.role ?? 'viewer' } : null,
    isPublic: collection.isPublic,
    publicUrl: collection.isPublic && collection.slug ? publicUrl(collection.slug) : null,
  };
}

export async function inviteByEmail(userId: string, collectionId: string, email: string, role: ShareRole) {
  const { collection } = await requireCollectionRole(collectionId, userId, 'owner');
  const invitee = await UserModel.findOne({ email }, { _id: 1 }).lean();
  if (invitee && roleOf(collection, String(invitee._id))) throw ApiError.conflict('That person is already a member');

  const token = newToken();
  collection.invites.pull({ email });
  collection.invites.push({ email, role, tokenHash: hashToken(token), invitedBy: toObjectId(userId), expiresAt: new Date(Date.now() + INVITE_TTL_MS) });
  await collection.save();

  const inviter = await UserModel.findById(userId, { name: 1 }).lean();
  const url = inviteUrl(token);
  const { sent } = await sendEmail({ to: email, ...inviteEmail({ inviter: inviter?.name ?? 'Someone', collection: collection.name, role, url }) });
  logActivity({ userId, action: 'collection.invited', entityType: 'collection', entityId: collection._id, collectionId: collection._id, meta: { role } });
  // The link is returned so the owner can share it directly when email isn't configured.
  return { emailed: sent, url };
}

export async function revokeInvite(userId: string, collectionId: string, inviteId: string) {
  const { collection } = await requireCollectionRole(collectionId, userId, 'owner');
  collection.invites.pull({ _id: inviteId });
  await collection.save();
}

export async function setInviteLink(userId: string, collectionId: string, enabled: boolean, role: ShareRole) {
  const { collection } = await requireCollectionRole(collectionId, userId, 'owner');
  if (!enabled) {
    collection.set('inviteLink', { enabled: false });
    await collection.save();
    return { enabled: false, url: null };
  }
  // A fresh token every time: re-enabling invalidates any link that leaked earlier.
  const token = newToken();
  collection.set('inviteLink', { enabled: true, role, tokenHash: hashToken(token) });
  await collection.save();
  return { enabled: true, role, url: inviteUrl(token) };
}

async function resolveInvite(token: string): Promise<{ collection: CollectionDoc; role: ShareRole; email?: string; invitedBy?: string }> {
  const hash = hashToken(token);
  const collection = await CollectionModel.findOne({ $or: [{ 'invites.tokenHash': hash }, { 'inviteLink.tokenHash': hash, 'inviteLink.enabled': true }] });
  if (!collection) throw ApiError.notFound('This invite is invalid or has been revoked');
  const invite = collection.invites.find((i) => i.tokenHash === hash);
  if (invite) {
    if (invite.expiresAt < new Date()) throw new ApiError(410, 'This invite has expired', 'GONE');
    return { collection, role: invite.role as ShareRole, email: invite.email, invitedBy: String(invite.invitedBy) };
  }
  return { collection, role: (collection.inviteLink?.role as ShareRole) ?? 'viewer', invitedBy: String(collection.ownerId) };
}

/** Public preview for the accept page (no sensitive data). */
export async function previewInvite(token: string) {
  const { collection, role, email, invitedBy } = await resolveInvite(token);
  const inviter = invitedBy ? await UserModel.findById(invitedBy, { name: 1 }).lean() : null;
  const itemCount = await ItemModel.countDocuments({ collectionId: collection._id, isArchived: false });
  return {
    collection: { name: collection.name, emoji: collection.emoji ?? null, color: collection.color ?? null, description: collection.description ?? '', itemCount },
    role,
    invitedBy: inviter?.name ?? null,
    // Mask the address: only enough to recognise it.
    email: email ? email.replace(/^(.).*?(@.*)$/, '$1•••$2') : null,
  };
}

export async function acceptInvite(userId: string, token: string) {
  const { collection, role, email } = await resolveInvite(token);
  const user = await UserModel.findById(userId, { email: 1 }).lean();
  if (email && user?.email !== email) throw ApiError.forbidden('This invite was sent to a different email address');

  if (!roleOf(collection, userId)) {
    collection.members.push({ userId: toObjectId(userId), role });
  }
  if (email) collection.invites.pull({ email });
  await collection.save();

  joinCollection(userId, String(collection._id));
  emitCollectionChanged(String(collection._id), [userId]);
  logActivity({ userId, action: 'collection.joined', entityType: 'collection', entityId: collection._id, collectionId: collection._id, meta: { role } });
  return toCollectionDTO(collection.toObject(), userId);
}

export async function updateMemberRole(userId: string, collectionId: string, memberId: string, role: ShareRole) {
  const { collection } = await requireCollectionRole(collectionId, userId, 'owner');
  const member = collection.members.find((m) => String(m.userId) === memberId);
  if (!member) throw ApiError.notFound('Member not found');
  if (member.role === 'owner') throw ApiError.badRequest('The owner’s role can’t be changed');
  member.role = role;
  await collection.save();
  emitCollectionChanged(collectionId);
}

/** Owners remove others; any non-owner can remove themselves (leave). */
export async function removeMember(userId: string, collectionId: string, memberId: string) {
  const leaving = memberId === userId;
  const { collection, role } = await requireCollectionRole(collectionId, userId, leaving ? 'viewer' : 'owner');
  if (leaving && role === 'owner') throw ApiError.badRequest('Owners can’t leave their own collection — delete it instead');
  const member = collection.members.find((m) => String(m.userId) === memberId);
  if (!member) throw ApiError.notFound('Member not found');
  if (member.role === 'owner') throw ApiError.badRequest('The owner can’t be removed');
  collection.members.pull({ userId: member.userId });
  await collection.save();
  emitCollectionChanged(collectionId, [memberId]);
  leaveCollection(memberId, collectionId);
}

export async function setPublic(userId: string, collectionId: string, isPublic: boolean) {
  const { collection } = await requireCollectionRole(collectionId, userId, 'owner');
  collection.isPublic = isPublic;
  if (isPublic && !collection.slug) collection.slug = slugify(collection.name);
  await collection.save();
  emitCollectionChanged(collectionId);
  return { isPublic, publicUrl: isPublic && collection.slug ? publicUrl(collection.slug) : null };
}

/** Read-only public page: safe fields only (no notes, no full text, no private metadata). */
export async function getPublicCollection(slug: string) {
  const collection = await CollectionModel.findOne({ slug, isPublic: true }).lean();
  if (!collection) throw ApiError.notFound('This collection is not public');
  const [owner, items] = await Promise.all([
    UserModel.findById(collection.ownerId, { name: 1 }).lean(),
    ItemModel.find(
      { collectionId: collection._id, isArchived: false, status: 'ready' },
      { title: 1, url: 1, type: 1, summary: 1, description: 1, tags: 1, category: 1, 'meta.siteName': 1, 'meta.coverImage': 1, 'meta.favicon': 1, 'meta.youtube.videoId': 1, 'file.url': 1, createdAt: 1 },
    )
      .sort({ createdAt: -1 })
      .limit(300)
      .lean(),
  ]);
  return {
    collection: { name: collection.name, description: collection.description ?? '', emoji: collection.emoji ?? null, color: collection.color ?? null, ownerName: owner?.name ?? 'Someone', updatedAt: collection.updatedAt },
    items: items.map((i) => ({
      id: String(i._id),
      title: i.title,
      url: i.url ?? null,
      type: i.type,
      summary: i.summary ?? i.description ?? null,
      tags: i.tags ?? [],
      category: i.category ?? null,
      siteName: i.meta?.siteName ?? null,
      coverImage: i.type === 'image' ? (i.file?.url ?? null) : (i.meta?.coverImage ?? null),
      favicon: i.meta?.favicon ?? null,
      youtubeId: i.meta?.youtube?.videoId ?? null,
      createdAt: i.createdAt,
    })),
  };
}

export async function reportPublicCollection(userId: string, slug: string, reason: (typeof REPORT_REASONS)[number], details: string) {
  const collection = await CollectionModel.findOne({ slug, isPublic: true }, { _id: 1, ownerId: 1 }).lean();
  if (!collection) throw ApiError.notFound('This collection is not public');
  if (String(collection.ownerId) === userId) throw ApiError.badRequest('You can’t report your own collection');
  try {
    await ReportModel.create({ collectionId: collection._id, reporterId: userId, reason, details });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return; // already reported by this user
    throw err;
  }
}
