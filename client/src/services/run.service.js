import { api } from './api.js';

export const runService = {
  /**
   * Records a completed browser-sandbox execution result on the server.
   * @param {string} roomId
   * @param {object} payload
   * @returns {Promise<object>}
   */
  async recordRun(roomId, payload) {
    const response = await api.post(`/rooms/${roomId}/runs`, payload);
    return response.data.data.run;
  },

  /**
   * Fetches recent runs for the room.
   * @param {string} roomId
   * @param {number} [limit=20]
   */
  async listRuns(roomId, limit = 20) {
    const response = await api.get(`/rooms/${roomId}/runs`, { params: { limit } });
    return response.data.data.runs;
  },

  /**
   * Fetches full details of a single run.
   * @param {string} roomId
   * @param {string} runId
   */
  async getRun(roomId, runId) {
    const response = await api.get(`/rooms/${roomId}/runs/${runId}`);
    return response.data.data.run;
  },
};
