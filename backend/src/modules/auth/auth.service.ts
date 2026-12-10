import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { UserModel, type UserDoc } from '../users/user.model';
import { SessionModel } from './session.model';
import {
  hashToken,
  refreshExpiryDate,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from './tokens';
import { ApiError } from '../../utils/ApiError';
import type { LoginInput, RegisterInput } from './auth.schema';

const BCRYPT_ROUNDS = 12;
// Compared against when the email is unknown so response timing doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('keepwise-timing-equaliser', BCRYPT_ROUNDS);

export interface ClientInfo {
  userAgent?: string;
  ip?: string;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** Creates a new session (one per device/login) and returns a fresh token pair. */
export async function createSession(user: UserDoc, client: ClientInfo): Promise<IssuedTokens> {
  const sessionId = new Types.ObjectId();
  const refreshToken = signRefreshToken({ sub: String(user._id), sid: String(sessionId) });
  await SessionModel.create({
    _id: sessionId,
    userId: user._id,
    tokenHash: hashToken(refreshToken),
    expiresAt: refreshExpiryDate(),
    userAgent: client.userAgent?.slice(0, 512),
    ip: client.ip,
  });
  const accessToken = signAccessToken({ sub: String(user._id), role: user.role });
  return { accessToken, refreshToken };
}

export async function register(input: RegisterInput, client: ClientInfo) {
  const exists = await UserModel.exists({ email: input.email });
  if (exists) throw ApiError.conflict('An account with this email already exists');

  const user = await UserModel.create({
    name: input.name,
    email: input.email,
    passwordHash: await hashPassword(input.password),
    lastLoginAt: new Date(),
    onboarding: { active: true },
  });
  const tokens = await createSession(user, client);
  return { user, tokens };
}

export async function login(input: LoginInput, client: ClientInfo) {
  const user = await UserModel.findOne({ email: input.email }).select('+passwordHash');
  const ok = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);

  if (!user || !user.passwordHash || !ok) {
    throw ApiError.unauthorized('Invalid email or password');
  }
  if (user.isDisabled) {
    throw ApiError.forbidden('This account has been disabled');
  }

  user.lastLoginAt = new Date();
  await user.save();
  const tokens = await createSession(user, client);
  return { user, tokens };
}

/**
 * Rotates the refresh token. If a valid-signature token doesn't match the session's
 * current hash, it was already used — treat as theft and revoke the session.
 */
export async function refresh(refreshToken: string) {
  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw ApiError.unauthorized('Invalid refresh token');
  }

  const session = await SessionModel.findById(payload.sid);
  if (!session || session.revokedAt || session.expiresAt < new Date() || String(session.userId) !== payload.sub) {
    throw ApiError.unauthorized('Session expired');
  }

  if (session.tokenHash !== hashToken(refreshToken)) {
    session.revokedAt = new Date();
    await session.save();
    throw ApiError.unauthorized('Session revoked');
  }

  const user = await UserModel.findById(payload.sub);
  if (!user || user.isDisabled) {
    session.revokedAt = new Date();
    await session.save();
    throw ApiError.unauthorized('Account unavailable');
  }

  const newRefresh = signRefreshToken({ sub: String(user._id), sid: String(session._id) });
  session.tokenHash = hashToken(newRefresh);
  session.lastUsedAt = new Date();
  await session.save();

  return {
    user,
    tokens: { accessToken: signAccessToken({ sub: String(user._id), role: user.role }), refreshToken: newRefresh },
  };
}

export async function logout(refreshToken: string | undefined): Promise<void> {
  if (!refreshToken) return;
  try {
    const payload = verifyRefreshToken(refreshToken);
    await SessionModel.updateOne({ _id: payload.sid, revokedAt: null }, { $set: { revokedAt: new Date() } });
  } catch {
    // Invalid/expired token: nothing to revoke.
  }
}

export async function revokeAllSessions(userId: string): Promise<void> {
  await SessionModel.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

/** Finds or creates a user from a verified Google profile, linking by verified email. */
export async function upsertGoogleUser(profile: {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}): Promise<UserDoc> {
  const email = profile.email.toLowerCase();
  let user = await UserModel.findOne({ googleId: profile.sub });
  if (!user) user = await UserModel.findOne({ email });

  if (user) {
    if (user.isDisabled) throw ApiError.forbidden('This account has been disabled');
    user.googleId = profile.sub;
    user.emailVerified = true;
    if (!user.avatarUrl && profile.picture) user.avatarUrl = profile.picture;
    user.lastLoginAt = new Date();
    await user.save();
    return user;
  }

  return UserModel.create({
    name: profile.name?.slice(0, 80) || email.split('@')[0],
    email,
    googleId: profile.sub,
    avatarUrl: profile.picture,
    emailVerified: true,
    lastLoginAt: new Date(),
    onboarding: { active: true },
  });
}
