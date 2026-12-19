import { api } from './api.js';

export const userService = {
  async updateProfile(payload) {
    const response = await api.patch('/users/me', payload);
    return response.data.data.user;
  },

  async changePassword(payload) {
    const response = await api.post('/users/me/password', payload);
    return response.data.data;
  },

  async logoutOtherSessions() {
    const response = await api.post('/users/me/logout-others');
    return response.data.data;
  },

  async deleteAccount(email, password) {
    const response = await api.delete('/users/me', { data: { email, password } });
    return response.data.data;
  },

  async addFavorite(roomId) {
    const response = await api.put(`/users/me/favorites/${roomId}`);
    return response.data.data;
  },

  async removeFavorite(roomId) {
    const response = await api.delete(`/users/me/favorites/${roomId}`);
    return response.data.data;
  },
};
