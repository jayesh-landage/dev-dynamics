import { ApiError } from '../utils/ApiError.js';

const PROTO_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function findUnsafeKey(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 12) return null;

  if (Array.isArray(obj)) {
    for (const item of obj) {
      const found = findUnsafeKey(item, depth + 1);
      if (found) return found;
    }
    return null;
  }

  for (const key of Object.getOwnPropertyNames(obj)) {
    if (PROTO_POLLUTION_KEYS.has(key) || key.startsWith('$') || key.includes('.')) {
      return key;
    }
    const found = findUnsafeKey(obj[key], depth + 1);
    if (found) return found;
  }
  return null;
}

/**
 * Rejects NoSQL-injection key patterns (keys starting with "$" or containing ".")
 * in request bodies and query parameters.
 */
export function sanitizeNoSql(req, _res, next) {
  const badBodyKey = req.body && !Buffer.isBuffer(req.body) ? findUnsafeKey(req.body) : null;
  if (badBodyKey) {
    return next(new ApiError(400, 'Invalid key in request body'));
  }
  const badQueryKey = req.query ? findUnsafeKey(req.query) : null;
  if (badQueryKey) {
    return next(new ApiError(400, 'Invalid key in query parameters'));
  }
  return next();
}
