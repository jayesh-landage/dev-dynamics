import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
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
const MAX_ACTIVE_REFRESH_SESSIONS = 10;

// Short-lived in-memory cache mapping rotated token hash -> issued replacement tokens
// so concurrent/StrictMode double-refresh requests within REFRESH_GRACE_WINDOW_MS succeed cleanly.
const graceCache = new Map();

function pruneGraceCache() {
  const now = Date.now();
  for (const [key, entry] of graceCache.entries()) {
    if (entry.expiresAt <= now) {
      graceCache.delete(key);
    }
  }
}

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

function pickRandomCursorColor() {
  const index = Math.floor(Math.random() * CURSOR_COLOR_PALETTE.length);
  return CURSOR_COLOR_PALETTE[index];
}

function sanitizeUser(userDoc) {
  return userDoc.toJSON();
}

/**
 * Registers a new user account, hashes the password, assigns a cursor color, and issues tokens.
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
  user.refreshSessions = [
    {
      hash: hashToken(refreshToken),
      familyId: crypto.randomUUID(),
      rememberMe: null,
      rotatedAt: null,
      graceUsed: false,
    },
  ];

  await user.save();

  return {
    user: sanitizeUser(user),
    accessToken,
    refreshToken,
    rememberMe: null,
  };
}

/**
 * Authenticates a user by email and password and issues fresh access and refresh tokens.
 */
export async function login({ email, password, rememberMe }) {
  const user = await User.findOne({ email }).select('+passwordHash +refreshSessions');
  if (!user) {
    throw new ApiError(401, 'Invalid credentials');
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    throw new ApiError(401, 'Invalid credentials');
  }

  const rememberChoice = typeof rememberMe === 'boolean' ? rememberMe : null;
  const accessToken = generateAccessToken(user._id);
  const refreshToken = generateRefreshToken(user._id, { rememberMe: rememberChoice });
  const hashedRefresh = hashToken(refreshToken);

  const activeSessions = (user.refreshSessions || [])
    .filter((s) => !s.rotatedAt)
    .slice(-(MAX_ACTIVE_REFRESH_SESSIONS - 1));

  activeSessions.push({
    hash: hashedRefresh,
    familyId: crypto.randomUUID(),
    rememberMe: rememberChoice,
    rotatedAt: null,
    graceUsed: false,
  });
  user.refreshSessions = activeSessions;

  await user.save();

  return {
    user: sanitizeUser(user),
    accessToken,
    refreshToken,
    rememberMe: rememberChoice,
  };
}

/**
 * Rotates a refresh token with a short grace window for concurrent/StrictMode double calls.
 * Reuse of a rotated token outside the grace window (or more than once) revokes the session family.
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

  const user = await User.findById(payload.sub).select('+refreshSessions +refreshTokens');
  if (!user) {
    throw new ApiError(401, 'User no longer exists');
  }

  pruneGraceCache();
  const incomingHash = hashToken(refreshToken);
  const session = (user.refreshSessions || []).find((s) => s.hash === incomingHash);

  if (!session) {
    // Unknown or already-pruned rotated token -> revoke all sessions as reuse precaution
    user.refreshSessions = [];
    user.refreshTokens = [];
    await user.save();
    throw new ApiError(401, 'Refresh token has been revoked');
  }

  if (session.rotatedAt) {
    const ageMs = Date.now() - new Date(session.rotatedAt).getTime();
    const graceEntry = graceCache.get(incomingHash);

    if (
      !session.graceUsed &&
      ageMs <= env.REFRESH_GRACE_WINDOW_MS &&
      graceEntry &&
      graceEntry.expiresAt > Date.now()
    ) {
      session.graceUsed = true;
      graceCache.delete(incomingHash);
      await user.save();

      return {
        user: sanitizeUser(user),
        accessToken: graceEntry.accessToken,
        refreshToken: graceEntry.refreshToken,
        rememberMe: graceEntry.rememberMe,
      };
    }

    // Reuse outside grace window or repeated reuse -> revoke the entire session family
    const compromisedFamily = session.familyId;
    user.refreshSessions = user.refreshSessions.filter((s) => s.familyId !== compromisedFamily);
    graceCache.delete(incomingHash);
    await user.save();
    throw new ApiError(401, 'Refresh token has been revoked');
  }

  const newAccessToken = generateAccessToken(user._id);
  const newRefreshToken = generateRefreshToken(user._id, {
    rememberMe: session.rememberMe === true,
  });
  const newHash = hashToken(newRefreshToken);

  session.rotatedAt = new Date();
  session.graceUsed = false;

  // Prune old rotated entries well past the grace window
  const pruneBefore = Date.now() - Math.max(env.REFRESH_GRACE_WINDOW_MS * 2, 30000);
  user.refreshSessions = user.refreshSessions.filter(
    (s) => !s.rotatedAt || new Date(s.rotatedAt).getTime() > pruneBefore
  );

  user.refreshSessions.push({
    hash: newHash,
    familyId: session.familyId,
    rememberMe: session.rememberMe,
    rotatedAt: null,
    graceUsed: false,
  });

  if (env.REFRESH_GRACE_WINDOW_MS > 0) {
    graceCache.set(incomingHash, {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      rememberMe: session.rememberMe,
      expiresAt: Date.now() + env.REFRESH_GRACE_WINDOW_MS,
    });
  }

  await user.save();

  return {
    user: sanitizeUser(user),
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
    rememberMe: session.rememberMe,
  };
}

/**
 * Revokes the provided refresh token's session family from the user's stored sessions.
 */
export async function logout(refreshToken) {
  if (!refreshToken) return;

  const decoded = decodeToken(refreshToken);
  if (!decoded?.sub) return;

  const tokenHash = hashToken(refreshToken);
  graceCache.delete(tokenHash);

  const user = await User.findById(decoded.sub).select('+refreshSessions +refreshTokens');
  if (!user) return;

  const targetSession = (user.refreshSessions || []).find((s) => s.hash === tokenHash);
  if (targetSession) {
    user.refreshSessions = user.refreshSessions.filter(
      (s) => s.familyId !== targetSession.familyId
    );
  }
  user.refreshTokens = (user.refreshTokens || []).filter((h) => h !== tokenHash);
  await user.save();
}

/**
 * Fetches a user profile by ID.
 */
export async function getCurrentUser(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }
  return sanitizeUser(user);
}
