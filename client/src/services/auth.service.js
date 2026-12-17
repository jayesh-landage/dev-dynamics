import { api } from './api.js';

export const authService = {
  /**
   * Registers a new user account.
   * @param {{ name: string, email: string, password: string }} payload
   */
  async register(payload) {
    const response = await api.post('/auth/register', payload);
    return response.data.data;
  },

  /**
   * Logs in an existing user.
   * @param {{ email: string, password: string }} payload
   */
  async login(payload) {
    const response = await api.post('/auth/login', payload);
    return response.data.data;
  },

  /**
   * Rotates the httpOnly refresh token cookie and returns a fresh access token.
   */
  async refresh() {
    const response = await api.post('/auth/refresh');
    return response.data.data;
  },

  /**
   * Revokes the current refresh token and clears the auth cookie.
   */
  async logout() {
    const response = await api.post('/auth/logout');
    return response.data.data;
  },

  /**
   * Fetches the currently authenticated user profile.
   */
  async getMe() {
    const response = await api.get('/auth/me');
    return response.data.data;
  },
};

