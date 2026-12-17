/**
 * Operational HTTP error with status code, optional validation details, and optional metadata.
 */
export class ApiError extends Error {
  /**
   * @param {number} statusCode - HTTP status code
   * @param {string} message - Human-readable error message
   * @param {Array<{field: string, message: string}>|null} [errors=null] - Field-level errors
   * @param {Record<string, unknown>|null} [meta=null] - Extra structured fields for the response
   */
  constructor(statusCode, message, errors = null, meta = null) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errors = errors;
    this.meta = meta;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}
