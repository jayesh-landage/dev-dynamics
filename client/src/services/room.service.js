import { api } from './api.js';

export const roomService = {
  /**
   * Creates a new room.
   * @param {{ name: string, description?: string, language?: string, isPrivate?: boolean, password?: string }} payload
   */
  async createRoom(payload) {
    const response = await api.post('/rooms', payload);
    return response.data.data.room;
  },

  /**
   * Lists rooms the current user belongs to, optionally filtered by name.
   * @param {string} [search]
   */
  async listRooms({ search = '', filter = 'all', sort = 'updated', page = 1, limit = 24 } = {}) {
    const params = {};
    if (search.trim()) params.search = search.trim();
    if (filter && filter !== 'all') params.filter = filter;
    if (sort && sort !== 'updated') params.sort = sort;
    if (page > 1) params.page = page;
    if (limit !== 24) params.limit = limit;

    const response = await api.get('/rooms', { params });
    return response.data.data;
  },

  async duplicateRoom(roomId) {
    const response = await api.post(`/rooms/${roomId}/duplicate`);
    return response.data.data.room;
  },

  /**
   * Fetches full room details for members.
   * @param {string} roomId
   */
  async getRoom(roomId) {
    const response = await api.get(`/rooms/${roomId}`);
    return response.data.data.room;
  },

  /**
   * Joins a room by shareable roomId with an optional password.
   * @param {string} roomId
   * @param {string} [password]
   */
  async joinRoom(roomId, password) {
    const body = password !== undefined && password !== '' ? { password } : {};
    const response = await api.post(`/rooms/${roomId}/join`, body);
    return response.data.data.room;
  },

  /**
   * Leaves a room (non-owners only).
   * @param {string} roomId
   */
  async leaveRoom(roomId) {
    const response = await api.post(`/rooms/${roomId}/leave`);
    return response.data.data;
  },

  /**
   * Updates room settings (owner only).
   * @param {string} roomId
   * @param {object} payload
   */
  async updateRoom(roomId, payload) {
    const response = await api.patch(`/rooms/${roomId}`, payload);
    return response.data.data.room;
  },

  /**
   * Changes a member's role to editor or viewer (owner only).
   * @param {string} roomId
   * @param {string} userId
   * @param {'editor'|'viewer'} role
   */
  async changeMemberRole(roomId, userId, role) {
    const response = await api.patch(`/rooms/${roomId}/members/${userId}`, { role });
    return response.data.data.room;
  },

  /**
   * Removes a member from a room (owner only).
   * @param {string} roomId
   * @param {string} userId
   */
  async kickMember(roomId, userId) {
    const response = await api.delete(`/rooms/${roomId}/members/${userId}`);
    return response.data.data.room;
  },

  /**
   * Permanently deletes a room (owner only).
   * @param {string} roomId
   */
  async deleteRoom(roomId) {
    const response = await api.delete(`/rooms/${roomId}`);
    return response.data.data;
  },
};

