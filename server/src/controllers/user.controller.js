import { getRefreshCookieOptions } from '../services/token.service.js';
import * as userService from '../services/user.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const addFavorite = asyncHandler(async (req, res) => {
  const data = await userService.addFavorite(req.user._id.toString(), req.params.roomId);
  res.status(200).json({ success: true, data });
});

export const removeFavorite = asyncHandler(async (req, res) => {
  const data = await userService.removeFavorite(req.user._id.toString(), req.params.roomId);
  res.status(200).json({ success: true, data });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const user = await userService.updateProfile(req.user._id.toString(), req.body);
  res.status(200).json({ success: true, data: { user } });
});

export const changePassword = asyncHandler(async (req, res) => {
  const result = await userService.changePassword(
    req.user._id.toString(),
    req.body,
    req.cookies?.refreshToken
  );
  res.status(200).json({ success: true, data: result });
});

export const logoutOtherSessions = asyncHandler(async (req, res) => {
  const result = await userService.logoutOtherSessions(
    req.user._id.toString(),
    req.cookies?.refreshToken
  );
  res.status(200).json({ success: true, data: result });
});

export const deleteAccount = asyncHandler(async (req, res) => {
  await userService.deleteAccount(req.user._id.toString(), req.body.email, req.body.password);
  const { httpOnly, secure, sameSite, path, domain } = getRefreshCookieOptions();
  const clearOptions = { httpOnly, secure, sameSite, path };
  if (domain) {
    clearOptions.domain = domain;
  }
  res.clearCookie('refreshToken', clearOptions);
  res.status(200).json({ success: true, data: { deleted: true } });
});
