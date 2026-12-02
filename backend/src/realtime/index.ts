import type http from 'node:http';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Emitter } from '@socket.io/redis-emitter';
import { Redis } from 'ioredis';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { ACCESS_COOKIE, verifyAccessToken } from '../modules/auth/tokens';
import { UserModel } from '../modules/users/user.model';
import { CollectionModel } from '../modules/collections/collection.model';

/**
 * Live updates. Clients only receive "something changed" signals (ids + action) and
 * refetch through the normal, permission-checked API — no item data is pushed over sockets.
 * Rooms: user:<id> (all of a user's tabs/devices), collection:<id> (collaborators).
 */
let io: Server | null = null;
let emitter: Emitter | null = null;
const redisClients: Redis[] = [];

const userRoom = (id: string) => `user:${id}`;
const collectionRoom = (id: string) => `collection:${id}`;

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function initRealtime(server: http.Server): Server {
  io = new Server(server, { cors: { origin: [...env.corsOrigins], credentials: true }, serveClient: false });

  if (env.REDIS_URL) {
    // Lets several API instances (and the standalone worker) reach every socket.
    const pub = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
    const sub = pub.duplicate();
    redisClients.push(pub, sub);
    io.adapter(createAdapter(pub, sub));
  }

  io.use(async (socket, next) => {
    try {
      const token = parseCookies(socket.request.headers.cookie)[ACCESS_COOKIE];
      if (!token) return next(new Error('unauthorized'));
      const { sub } = verifyAccessToken(token);
      const user = await UserModel.findById(sub, { isDisabled: 1 }).lean();
      if (!user || user.isDisabled) return next(new Error('unauthorized'));
      socket.data.userId = sub;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', async (socket) => {
    const userId = socket.data.userId as string;
    await socket.join(userRoom(userId));
    const collections = await CollectionModel.find({ 'members.userId': userId }, { _id: 1 }).lean();
    if (collections.length) await socket.join(collections.map((c) => collectionRoom(String(c._id))));
  });

  logger.info({ redis: Boolean(env.REDIS_URL) }, 'Realtime ready');
  return io;
}

/** For the standalone worker: publish through Redis to whichever API instance holds the sockets. */
export function initRealtimeEmitter(): void {
  if (io || emitter || !env.REDIS_URL) return;
  const client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  redisClients.push(client);
  emitter = new Emitter(client);
}

const target = () => io ?? emitter;

export type ItemAction = 'created' | 'updated' | 'deleted';

export function emitItemChanged(e: { itemId: string; userId: string; collectionIds?: Array<string | null | undefined>; action: ItemAction }): void {
  const t = target();
  if (!t) return;
  const rooms = [userRoom(e.userId), ...(e.collectionIds ?? []).filter((c): c is string => Boolean(c)).map(collectionRoom)];
  t.to(rooms).emit('item:changed', { id: e.itemId, action: e.action });
}

/** Many items changed at once (bulk actions). */
export function emitLibraryChanged(userId: string, collectionIds: string[] = []): void {
  target()?.to([userRoom(userId), ...collectionIds.map(collectionRoom)]).emit('library:changed', {});
}

export function emitCollectionChanged(collectionId: string, alsoUserIds: string[] = []): void {
  target()?.to([collectionRoom(collectionId), ...alsoUserIds.map(userRoom)]).emit('collection:changed', { id: collectionId });
}

export function joinCollection(userId: string, collectionId: string): void {
  target()?.in(userRoom(userId)).socketsJoin(collectionRoom(collectionId));
}

export function leaveCollection(userId: string, collectionId: string): void {
  target()?.in(userRoom(userId)).socketsLeave(collectionRoom(collectionId));
}

export async function closeRealtime(): Promise<void> {
  await new Promise<void>((resolve) => (io ? io.close(() => resolve()) : resolve()));
  io = null;
  emitter = null;
  await Promise.all(redisClients.splice(0).map((c) => c.quit().catch(() => undefined)));
}
