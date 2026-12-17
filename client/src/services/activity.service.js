import { api } from './api.js';

export const activityService = {
  async listActivity(roomId, { before, limit = 30, category = 'all' } = {}) {
    const res = await api.get(`/rooms/${roomId}/activity`, {
      params: { before, limit, category },
    });
    return res.data.data;
  },
};
