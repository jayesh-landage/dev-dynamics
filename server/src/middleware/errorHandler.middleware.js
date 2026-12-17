import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';

/**
 * Forwards unmatched routes to the global error handler as a 404 ApiError.
 */
export function notFoundHandler(req, _res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Global Express error handler returning a consistent JSON error payload with requestId.
 */
export function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let errors = err.errors || undefined;

  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Validation failed';
    errors = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
  } else if (err.code === 11000) {
    statusCode = 409;
    const duplicateField = Object.keys(err.keyPattern || {})[0] || 'field';
    message = `${duplicateField.charAt(0).toUpperCase() + duplicateField.slice(1)} is already in use`;
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Invalid or expired token';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request payload exceeds size limit';
  }

  if (statusCode >= 500) {
    logger.error({ requestId: req.id, err }, 'Unhandled server error');
    if (env.NODE_ENV === 'production' && !(err instanceof ApiError)) {
      message = 'Internal server error';
    }
  }

  const payload = {
    success: false,
    message,
    requestId: req.id,
  };

  if (errors) {
    payload.errors = errors;
  }

  if (err.meta && typeof err.meta === 'object') {
    Object.assign(payload, err.meta);
  }

  res.status(statusCode).json(payload);
}
