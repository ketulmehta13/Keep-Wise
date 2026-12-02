import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import jwt from 'jsonwebtoken';
import { ApiError } from '../utils/ApiError';
import { logger } from '../config/logger';
import { env } from '../config/env';

export const notFound: RequestHandler = (req, _res, next) => {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
};

interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;

  if (err instanceof ZodError) {
    return ApiError.badRequest(
      'Validation failed',
      err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return ApiError.badRequest(
      'Validation failed',
      Object.values(err.errors).map((e) => ({ path: e.path, message: e.message })),
    );
  }

  if (err instanceof mongoose.Error.CastError) {
    return ApiError.badRequest(`Invalid value for ${err.path}`);
  }

  if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
    const fields = Object.keys((err as { keyValue?: Record<string, unknown> }).keyValue ?? {});
    return ApiError.conflict(`Duplicate value for ${fields.join(', ') || 'a unique field'}`);
  }

  if (err instanceof jwt.TokenExpiredError) {
    return new ApiError(401, 'Session expired', 'TOKEN_EXPIRED');
  }
  if (err instanceof jwt.JsonWebTokenError) {
    return ApiError.unauthorized('Invalid token');
  }

  // body-parser errors (malformed JSON, payload too large)
  if (typeof err === 'object' && err !== null && 'status' in err && 'type' in err) {
    const e = err as { status: number; type: string };
    if (e.status >= 400 && e.status < 500) {
      return new ApiError(
        e.status,
        e.type === 'entity.too.large' ? 'Payload too large' : 'Malformed request body',
        'BAD_REQUEST',
      );
    }
  }

  return new ApiError(500, 'Something went wrong', 'INTERNAL');
}

// Express identifies error handlers by arity, so `_next` must stay.
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const apiErr = toApiError(err);

  if (apiErr.statusCode >= 500) {
    logger.error({ err, path: req.originalUrl, method: req.method }, 'Unhandled error');
  }

  const body: ErrorBody = {
    error: {
      code: apiErr.code,
      message: apiErr.message,
      ...(apiErr.details !== undefined ? { details: apiErr.details } : {}),
    },
  };

  if (!env.isProd && apiErr.statusCode >= 500 && err instanceof Error) {
    body.error.details = { stack: err.stack };
  }

  res.status(apiErr.statusCode).json(body);
};
