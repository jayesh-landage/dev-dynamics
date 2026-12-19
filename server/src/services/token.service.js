import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const DEFAULT_REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const REMEMBER_ME_REFRESH_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Parses a duration string like "15m", "60s", "7d", or "12h" into milliseconds.
 * Falls back to 7 days if unrecognized.
 * @param {string} ttl
 * @returns {number}
 */
export function parseDurationMs(ttl) {
  if (typeof ttl === 'number' && Number.isFinite(ttl) && ttl > 0) {
    return ttl * 1000;
  }
  const match = String(ttl || '')
    .trim()
    .match(/^(\d+)\s*(ms|s|m|h|d)$/i);
  if (!match) return DEFAULT_REFRESH_MS;
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    ms: 1,
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * (multipliers[unit] || 1000);
}

const JWT_ISSUER = 'devdynamics';
const JWT_ACCESS_AUDIENCE = 'devdynamics:access';
const JWT_REFRESH_AUDIENCE = 'devdynamics:refresh';

/**
 * Signs a short-lived JWT access token for API authentication.
 * @param {string} userId - MongoDB user ID
 * @returns {string} Signed JWT access token
 */
export function generateAccessToken(userId) {
  return jwt.sign({}, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    issuer: JWT_ISSUER,
    audience: JWT_ACCESS_AUDIENCE,
    subject: String(userId),
    expiresIn: env.ACCESS_TOKEN_TTL,
  });
}

/**
 * Signs a long-lived JWT refresh token with a unique jti for rotation tracking.
 * @param {string} userId - MongoDB user ID
 * @param {{ rememberMe?: boolean }} [options]
 * @returns {string} Signed JWT refresh token
 */
export function generateRefreshToken(userId, { rememberMe } = {}) {
  return jwt.sign({}, env.JWT_REFRESH_SECRET, {
    algorithm: 'HS256',
    issuer: JWT_ISSUER,
    audience: JWT_REFRESH_AUDIENCE,
    subject: String(userId),
    expiresIn: rememberMe === true ? '30d' : env.REFRESH_TOKEN_TTL,
    jwtid: crypto.randomUUID(),
  });
}

/**
 * Verifies a JWT access token and returns its decoded payload.
 * @param {string} token - Raw JWT access token
 * @returns {import('jsonwebtoken').JwtPayload} Decoded JWT payload
 */
export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_ACCESS_SECRET, {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_ACCESS_AUDIENCE,
  });
}

/**
 * Verifies a JWT refresh token and returns its decoded payload.
 * @param {string} token - Raw JWT refresh token
 * @returns {import('jsonwebtoken').JwtPayload} Decoded JWT payload
 */
export function verifyRefreshToken(token) {
  return jwt.verify(token, env.JWT_REFRESH_SECRET, {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_REFRESH_AUDIENCE,
  });
}

/**
 * Decodes a JWT without verifying signature or expiry (used for best-effort revocation on logout).
 * @param {string} token - Raw JWT token
 * @returns {import('jsonwebtoken').JwtPayload|null}
 */
export function decodeToken(token) {
  const decoded = jwt.decode(token);
  return decoded && typeof decoded === 'object' ? decoded : null;
}

/**
 * Computes a deterministic SHA-256 hex digest of a refresh token for database storage.
 * @param {string} token - Raw refresh token
 * @returns {string} Hex-encoded SHA-256 hash
 */
export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Returns cookie configuration for the httpOnly refresh token cookie.
 * - rememberMe === true  -> 30-day persistent cookie
 * - rememberMe === false -> session cookie (no maxAge)
 * - rememberMe == null   -> REFRESH_TOKEN_TTL (default 7 days)
 * @param {{ rememberMe?: boolean|null }} [options]
 * @returns {import('express').CookieOptions}
 */
export function getRefreshCookieOptions({ rememberMe } = {}) {
  const options = {
    httpOnly: true,
    secure: env.NODE_ENV === 'production' || env.COOKIE_SAMESITE === 'none',
    sameSite: env.COOKIE_SAMESITE,
    path: '/api/auth',
  };

  if (env.COOKIE_DOMAIN) {
    options.domain = env.COOKIE_DOMAIN;
  }

  if (rememberMe === true) {
    options.maxAge = REMEMBER_ME_REFRESH_MS;
  } else if (rememberMe !== false) {
    options.maxAge = parseDurationMs(env.REFRESH_TOKEN_TTL);
  }

  return options;
}
