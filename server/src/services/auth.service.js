import bcrypt from 'bcrypt';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import {
  decodeToken,
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  verifyRefreshToken,
} from './token.service.js';

const BCRYPT_SALT_ROUNDS = 12;
const MAX_ACTIVE_REFRESH_TOKENS = 10;

const CURSOR_COLOR_PALETTE = [
  '#6366f1', // Indigo
  '#8b5cf6', // Violet
  '#ec4899', // Pink
  '#f43f5e', // Rose
  '#f97316', // Orange
  '#eab308', // Amber
  '#22c55e', // Emerald
  '#14b8a6', // Teal
  '#06b6d4', // Cyan
  '#3b82f6', // Blue
];

/**
 * Picks a random pleasant hex color for collaborative cursor presence.
 * @returns {string} Hex color string
 */
function pickRandomCursorColor() {
  const index = Math.floor(Math.random() * CURSOR_COLOR_PALETTE.length);
  return CURSOR_COLOR_PALETTE[index];
}

/**
 * Removes sensitive fields from a Mongoose user document before returning to clients.
 * @param {import('mongoose').Document} userDoc
 * @returns {object} Safe plain user object
 */
function sanitizeUser(userDoc) {
  return userDoc.toJSON();
}

/**
 * Registers a new user account, hashes the password, assigns a cursor color, and issues tokens.
 * @param {{ name: string, email: string, password: string }} input - Registration details
 * @returns {Promise<{ user: object, accessToken: string, refreshToken: string }>}
 */
export async function register({ name, email, password }) {
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw new ApiError(409, 'Email is already registered');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
  const user = new User({
    name,
    email,
    passwordHash,
    color: pickRandomCursorColor(),
  });

  const accessToken = generateAccessToken(user._id);
  const refreshToken = generateRefreshToken(user._id);
  user.refreshTokens = [hashToken(refreshToken)];

  await user.save();

  return {
    user: sanitizeUser(user),
    accessToken,
    refreshToken,
  };
}

/**
 * Authenticates a user by email and password and issues fresh access and refresh tokens.
 * @param {{ email: string, password: string }} input - Login credentials
 * @returns {Promise<{ user: object, accessToken: string, refreshToken: string }>}
 */
export async function login({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash +refreshTokens');
  if (!user) {
    throw new ApiError(401, 'Invalid credentials');
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    throw new ApiError(401, 'Invalid credentials');
  }

  const accessToken = generateAccessToken(user._id);
  const refreshToken = generateRefreshToken(user._id);
  const hashedRefresh = hashToken(refreshToken);

  // Keep only the most recent sessions to prevent unbounded token array growth
  const activeTokens = user.refreshTokens.slice(-(MAX_ACTIVE_REFRESH_TOKENS - 1));
  activeTokens.push(hashedRefresh);
  user.refreshTokens = activeTokens;

  await user.save();

  return {
    user: sanitizeUser(user),
    accessToken,
    refreshToken,
  };
}

/**
 * Rotates a refresh token: verifies it, revokes the old hash, and issues a new token pair.
 * Revokes all sessions for the user if reuse of an already-rotated token is detected.
 * @param {string|undefined} refreshToken - Raw refresh token from httpOnly cookie
 * @returns {Promise<{ user: object, accessToken: string, refreshToken: string }>}
 */
export async function refresh(refreshToken) {
  if (!refreshToken) {
    throw new ApiError(401, 'Refresh token missing');
  }

  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new ApiError(401, 'Invalid or expired refresh token');
  }

  const user = await User.findById(payload.sub).select('+refreshTokens');
  if (!user) {
    throw new ApiError(401, 'User no longer exists');
  }

  const incomingHash = hashToken(refreshToken);
  const tokenIndex = user.refreshTokens.indexOf(incomingHash);

  if (tokenIndex === -1) {
    // Reuse detection: a cryptographically valid refresh token is absent from the store,
    // indicating it was already rotated or revoked; clear all sessions as a precaution.
    user.refreshTokens = [];
    await user.save();
    throw new ApiError(401, 'Refresh token has been revoked');
  }

  const newAccessToken = generateAccessToken(user._id);
  const newRefreshToken = generateRefreshToken(user._id);
  const newHash = hashToken(newRefreshToken);

  user.refreshTokens.splice(tokenIndex, 1, newHash);
  await user.save();

  return {
    user: sanitizeUser(user),
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
  };
}

/**
 * Revokes the provided refresh token from the user's stored sessions.
 * @param {string|undefined} refreshToken - Raw refresh token from httpOnly cookie
 * @returns {Promise<void>}
 */
export async function logout(refreshToken) {
  if (!refreshToken) return;

  const decoded = decodeToken(refreshToken);
  if (!decoded?.sub) return;

  const tokenHash = hashToken(refreshToken);
  await User.findByIdAndUpdate(decoded.sub, {
    $pull: { refreshTokens: tokenHash },
  });
}

/**
 * Fetches a user profile by ID.
 * @param {string} userId - MongoDB user ID
 * @returns {Promise<object>} Safe user object
 */
export async function getCurrentUser(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }
  return sanitizeUser(user);
}

