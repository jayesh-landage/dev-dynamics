import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY = '7d';
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Signs a short-lived JWT access token for API authentication.
 * @param {string} userId - MongoDB user ID
 * @returns {string} Signed JWT access token
 */
export function generateAccessToken(userId) {
  return jwt.sign({}, env.JWT_ACCESS_SECRET, {
    subject: String(userId),
    expiresIn: ACCESS_TOKEN_EXPIRY,
  });
}

/**
 * Signs a long-lived JWT refresh token with a unique jti for rotation tracking.
 * @param {string} userId - MongoDB user ID
 * @returns {string} Signed JWT refresh token
 */
export function generateRefreshToken(userId) {
  return jwt.sign({}, env.JWT_REFRESH_SECRET, {
    subject: String(userId),
    expiresIn: REFRESH_TOKEN_EXPIRY,
    jwtid: crypto.randomUUID(),
  });
}

/**
 * Verifies a JWT access token and returns its decoded payload.
 * @param {string} token - Raw JWT access token
 * @returns {import('jsonwebtoken').JwtPayload} Decoded JWT payload
 */
export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_ACCESS_SECRET);
}

/**
 * Verifies a JWT refresh token and returns its decoded payload.
 * @param {string} token - Raw JWT refresh token
 * @returns {import('jsonwebtoken').JwtPayload} Decoded JWT payload
 */
export function verifyRefreshToken(token) {
  return jwt.verify(token, env.JWT_REFRESH_SECRET);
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
 * @returns {import('express').CookieOptions}
 */
export function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production' || env.COOKIE_SAMESITE === 'none',
    sameSite: env.COOKIE_SAMESITE,
    path: '/api/auth',
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  };
}

