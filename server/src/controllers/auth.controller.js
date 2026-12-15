import * as authService from '../services/auth.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  AUTH_COOKIE_NAME,
  getAuthCookieBaseOptions,
  getAuthCookieOptions,
} from '../utils/cookies.js';
import { sendSuccess } from '../utils/response.js';

export const register = asyncHandler(async (req, res) => {
  const { user, token } = await authService.registerCitizen(req.body);
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
  return sendSuccess(res, { user }, { status: 201 });
});

export const login = asyncHandler(async (req, res) => {
  const { user, token } = await authService.loginUser(req.body);
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
  return sendSuccess(res, { user });
});

export const logout = asyncHandler(async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.clearCookie(AUTH_COOKIE_NAME, getAuthCookieBaseOptions());
  return sendSuccess(res, { message: 'Logged out successfully' });
});

export const getMe = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  return sendSuccess(res, { user: req.user });
});
