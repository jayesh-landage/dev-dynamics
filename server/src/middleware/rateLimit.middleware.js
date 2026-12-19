import rateLimit from 'express-rate-limit';

/**
 * Limits authentication endpoints (/register, /login) to 10 requests per 15 minutes per IP.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      message: 'Too many authentication attempts. Please try again after 15 minutes.',
    });
  },
});

/**
 * Limits room join requests to slow down password guessing on protected rooms.
 */
export const joinRoomRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      message: 'Too many join attempts. Please try again after 15 minutes.',
    });
  },
});

/**
 * Generous rate limit on /auth/refresh so proactive refreshes, multi-tab usage,
 * and Render cold-start retries work normally while abusive hammering is throttled.
 */
export const refreshRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      message: 'Too many session refresh requests. Please try again shortly.',
    });
  },
});
