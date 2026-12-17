import { api } from './api.js';

export const chatService = {
  /**
   * Fetches paginated chat messages (newest first from server).
   * @param {string} roomId
   * @param {{ before?: string, limit?: number }} [params]
   */
  async listMessages(roomId, { before, limit = 30 } = {}) {
    const query = { limit };
    if (before) query.before = before;
    const response = await api.get(`/rooms/${roomId}/messages`, { params: query });
    return response.data.data;
  },

  /**
   * Edits a message owned by the current user.
   * @param {string} roomId
   * @param {string} messageId
   * @param {string} text
   */
  async editMessage(roomId, messageId, text) {
    const response = await api.patch(`/rooms/${roomId}/messages/${messageId}`, { text });
    return response.data.data.message;
  },

  /**
   * Soft-deletes a message (author or room owner).
   * @param {string} roomId
   * @param {string} messageId
   */
  async deleteMessage(roomId, messageId) {
    const response = await api.delete(`/rooms/${roomId}/messages/${messageId}`);
    return response.data.data;
  },
};

