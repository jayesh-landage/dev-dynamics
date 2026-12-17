import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-goog-api-key"]',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.token',
      '*.accessToken',
      '*.refreshToken',
      '*.apiKey',
      '*.OPENAI_API_KEY',
      '*.ANTHROPIC_API_KEY',
      '*.GEMINI_API_KEY',
      '*.content',
    ],
    censor: '[REDACTED]',
  },
});

/**
 * Lightweight logger for Yjs lifecycle events; routed through Pino.
 */
export const yjsLogger = {
  info(message, meta = '') {
    if (env.NODE_ENV === 'production') return;
    logger.debug({ component: 'yjs', meta }, message);
  },

  error(message, error) {
    logger.error({ component: 'yjs', err: error }, message);
  },
};
