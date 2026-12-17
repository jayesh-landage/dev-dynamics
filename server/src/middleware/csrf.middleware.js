import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Basic CSRF defense for cookie-authenticated endpoints (/auth/refresh, /auth/logout).
 * Requires a custom X-Requested-With header (browsers block cross-origin custom headers
 * without CORS preflight) and validates Origin against CLIENT_URL when present.
 */
export function csrfProtectCookieEndpoint(req, _res, next) {
  const requestedWith = req.get('X-Requested-With');
  if (!requestedWith) {
    return next(new ApiError(403, 'Missing required X-Requested-With header'));
  }

  const origin = req.get('Origin');
  if (origin) {
    try {
      const allowedOrigin = new URL(env.CLIENT_URL).origin;
      const reqOrigin = new URL(origin).origin;
      if (reqOrigin !== allowedOrigin) {
        return next(new ApiError(403, 'Origin not allowed'));
      }
    } catch {
      return next(new ApiError(403, 'Invalid Origin header'));
    }
  }

  return next();
}
