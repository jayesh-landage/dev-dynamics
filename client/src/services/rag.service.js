import { api } from './api.js';

export const ragService = {
  /**
   * Fetches the current RAG index status for a room.
   * @param {string} roomId
   */
  async getIndexStatus(roomId) {
    const res = await api.get(`/rooms/${roomId}/ai/index`);
    return res.data.data.index;
  },

  /**
   * Triggers a background re-index for a room.
   * @param {string} roomId
   * @param {boolean} [force=false]
   */
  async triggerIndex(roomId, force = false) {
    const res = await api.post(`/rooms/${roomId}/ai/index`, { force });
    return res.data.data.index;
  },

  /**
   * Searches indexed code chunks in a room.
   * @param {string} roomId
   * @param {{ query: string, topK?: number, currentFileId?: string }} payload
   */
  async searchCode(roomId, payload) {
    const res = await api.post(`/rooms/${roomId}/ai/search`, payload);
    return res.data.data;
  },
};
