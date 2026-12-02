import type { RequestHandler } from 'express';
import { ApiError } from '../utils/ApiError';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'KeepWise';

/**
 * Auth cookies may be SameSite=None in cross-site deployments, so state-changing
 * requests must carry a custom header. Browsers only let a page set custom headers
 * cross-origin after a CORS preflight, which our CORS policy only grants to trusted
 * origins — so a forged form post from another site is rejected.
 */
export function requireCsrfHeader(exemptPaths: string[] = []): RequestHandler {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    if (exemptPaths.some((p) => req.path.startsWith(p))) return next();
    if (req.headers.authorization?.startsWith('Bearer ')) return next(); // non-cookie clients
    if (req.get(CSRF_HEADER) !== CSRF_VALUE) {
      return next(ApiError.forbidden('Missing or invalid CSRF header'));
    }
    next();
  };
}
