import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';

/**
 * CSRF defense for cookie-authenticated endpoints (/auth/refresh, /auth/logout).
 * Accepts the request if:
 *  - Origin header matches CLIENT_URL (exact scheme + host), OR
 *  - Origin is absent and Referer header origin matches CLIENT_URL, OR
 *  - Origin and Referer are both absent (e.g. stripped by a same-origin proxy) and X-Requested-With is present.
 * Rejects with 403 and logs a warning (without secrets) otherwise.
 */
export function csrfProtectCookieEndpoint(req, _res, next) {
  let allowedOrigin;
  try {
    allowedOrigin = new URL(env.CLIENT_URL).origin;
  } catch {
    logger.warn({ path: req.originalUrl }, 'CSRF rejected: invalid CLIENT_URL configuration');
    return next(new ApiError(403, 'Invalid server origin configuration'));
  }

  const origin = req.get('Origin');
  if (origin) {
    try {
      const reqOrigin = new URL(origin).origin;
      if (reqOrigin === allowedOrigin) {
        return next();
      }
      logger.warn(
        { origin: reqOrigin, allowedOrigin, path: req.originalUrl },
        'CSRF rejected: Origin header mismatch'
      );
      return next(new ApiError(403, 'Origin not allowed'));
    } catch {
      logger.warn({ path: req.originalUrl }, 'CSRF rejected: malformed Origin header');
      return next(new ApiError(403, 'Invalid Origin header'));
    }
  }

  const referer = req.get('Referer');
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (refOrigin === allowedOrigin) {
        return next();
      }
      logger.warn(
        { refererOrigin: refOrigin, allowedOrigin, path: req.originalUrl },
        'CSRF rejected: Referer origin mismatch'
      );
      return next(new ApiError(403, 'Origin not allowed'));
    } catch {
      logger.warn({ path: req.originalUrl }, 'CSRF rejected: malformed Referer header');
      return next(new ApiError(403, 'Invalid Referer header'));
    }
  }

  const requestedWith = req.get('X-Requested-With');
  if (requestedWith) {
    return next();
  }

  logger.warn(
    { path: req.originalUrl },
    'CSRF rejected: missing Origin, Referer, and X-Requested-With header'
  );
  return next(new ApiError(403, 'Missing required X-Requested-With header'));
}
