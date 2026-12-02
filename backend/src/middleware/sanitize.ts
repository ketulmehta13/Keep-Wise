import type { RequestHandler } from 'express';

/**
 * Strips keys that could be interpreted as MongoDB operators (`$gt`, `a.b`) from
 * user-controlled input to prevent NoSQL injection. Works with Express 5, where
 * `req.query` is a getter (express-mongo-sanitize does not).
 */
function clean(value: unknown, depth = 0): unknown {
  if (depth > 20) return undefined;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) {
      if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor') continue;
      out[key] = clean(v, depth + 1);
    }
    return out;
  }
  return value;
}

export const sanitizeInput: RequestHandler = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') req.body = clean(req.body);
  if (req.params) req.params = clean(req.params) as typeof req.params;
  const query = clean(req.query);
  Object.defineProperty(req, 'query', { value: query, writable: true, configurable: true, enumerable: true });
  next();
};
