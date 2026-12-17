import * as authService from '../services/auth.service.js';
import { getRefreshCookieOptions } from '../services/token.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const REFRESH_COOKIE_NAME = 'refreshToken';

/**
 * Sets the httpOnly refresh token cookie on the response.
 * @param {import('express').Response} res
 * @param {string} refreshToken
 */
function setRefreshCookie(res, refreshToken) {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
}

/**
 * Clears the httpOnly refresh token cookie using matching cookie attributes.
 * @param {import('express').Response} res
 */
function clearRefreshCookie(res) {
  const { httpOnly, secure, sameSite, path } = getRefreshCookieOptions();
  res.clearCookie(REFRESH_COOKIE_NAME, { httpOnly, secure, sameSite, path });
}

export const register = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken } = await authService.register(req.body);
  setRefreshCookie(res, refreshToken);

  res.status(201).json({
    success: true,
    data: { user, accessToken },
  });
});

export const login = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken } = await authService.login(req.body);
  setRefreshCookie(res, refreshToken);

  res.status(200).json({
    success: true,
    data: { user, accessToken },
  });
});

export const refresh = asyncHandler(async (req, res) => {
  const incomingRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  const { user, accessToken, refreshToken } = await authService.refresh(incomingRefreshToken);
  setRefreshCookie(res, refreshToken);

  res.status(200).json({
    success: true,
    data: { user, accessToken },
  });
});

export const logout = asyncHandler(async (req, res) => {
  const incomingRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  await authService.logout(incomingRefreshToken);
  clearRefreshCookie(res);

  res.status(200).json({
    success: true,
    data: { message: 'Logged out successfully' },
  });
});

export const me = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    data: { user: req.user },
  });
});

