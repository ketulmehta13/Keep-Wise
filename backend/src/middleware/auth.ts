import type { RequestHandler } from 'express';
import { ACCESS_COOKIE, verifyAccessToken } from '../modules/auth/tokens';
import { UserModel, type UserRole } from '../modules/users/user.model';
import { ApiError } from '../utils/ApiError';
import { setMonitoringUser } from '../config/sentry';

function extractToken(req: Parameters<RequestHandler>[0]): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return req.cookies?.[ACCESS_COOKIE] as string | undefined;
}

/**
 * Verifies the access token and loads the user so disabled accounts are locked out
 * immediately rather than when their token expires.
 */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) return next(ApiError.unauthorized());

  const payload = verifyAccessToken(token); // throws → error handler → 401
  const user = await UserModel.findById(payload.sub).select('name email role isDisabled').lean();
  if (!user) return next(ApiError.unauthorized());
  if (user.isDisabled) return next(ApiError.forbidden('This account has been disabled'));

  req.user = { id: String(user._id), name: user.name, email: user.email, role: user.role };
  setMonitoringUser(req.user.id); // id only — never the email
  next();
};

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden());
    next();
  };
}
