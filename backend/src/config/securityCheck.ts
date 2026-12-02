import { env } from './env';
import { logger } from './logger';

/**
 * Startup self-check for deployment mistakes that code can detect. Some protections
 * live outside the app (e.g. the MongoDB Atlas IP access list) — see docs/security.md.
 * Returns the warnings so tests can assert on them.
 */
export function securityWarnings(e: Pick<typeof env, 'isProd' | 'COOKIE_SECURE' | 'CLIENT_URL' | 'SERVER_URL' | 'MONGODB_URI' | 'corsOrigins'> = env): string[] {
  const warnings: string[] = [];
  const uri = e.MONGODB_URI;
  const localDb = /mongodb:\/\/(localhost|127\.0\.0\.1|mongo|mongodb)([:/]|$)/i.test(uri);
  const tlsDb = uri.startsWith('mongodb+srv://') || /[?&](tls|ssl)=true/i.test(uri);
  if (!localDb && !tlsDb) warnings.push('MONGODB_URI points at a remote database without TLS (use mongodb+srv:// or add tls=true).');

  if (e.isProd) {
    if (!e.COOKIE_SECURE) warnings.push('COOKIE_SECURE is off in production — session cookies could be sent over plain HTTP.');
    if (!e.CLIENT_URL.startsWith('https://')) warnings.push('CLIENT_URL is not https:// in production.');
    if (!e.SERVER_URL.startsWith('https://')) warnings.push('SERVER_URL is not https:// in production.');
    if (e.corsOrigins.some((o) => /localhost|127\.0\.0\.1/.test(o))) warnings.push('CORS allows a localhost origin in production.');
    if (uri.includes('mongodb.net')) {
      warnings.push('Check the Atlas IP access list allows only your servers (not 0.0.0.0/0) — see docs/security.md.');
    }
  }
  return warnings;
}

export function logSecurityWarnings(): void {
  for (const w of securityWarnings()) logger.warn(`[security] ${w}`);
}
