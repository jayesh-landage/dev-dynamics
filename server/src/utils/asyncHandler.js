/**
 * Wraps an async Express handler and forwards rejected promises to Express error middleware.
 * @param {Function} fn - Async route handler or middleware
 * @returns {Function}
 */
export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

