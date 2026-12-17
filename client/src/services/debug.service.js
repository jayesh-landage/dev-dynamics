import { api } from './api.js';

async function gzipJson(obj) {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'undefined') {
    throw new Error('Browser does not support CompressionStream(gzip)');
  }
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  writer.write(jsonBytes);
  writer.close();
  const compressedBuf = await new Response(cs.readable).arrayBuffer();
  return compressedBuf;
}

export const debugService = {
  /**
   * Gzips a debug trace and uploads it to start (or replace) a room debug session.
   * @param {string} roomId
   * @param {object} trace
   */
  async uploadSession(roomId, trace) {
    const gzBuffer = await gzipJson(trace);
    const res = await api.post(`/rooms/${roomId}/debug/sessions`, gzBuffer, {
      headers: {
        'Content-Type': 'application/octet-stream',
      },
    });
    return res.data.data.session;
  },

  /**
   * Fetches the active debug session metadata for a room, or null if none (404).
   * @param {string} roomId
   */
  async getSession(roomId) {
    try {
      const res = await api.get(`/rooms/${roomId}/debug/session`);
      return res.data.data.session;
    } catch (error) {
      if (error?.response?.status === 404) return null;
      throw error;
    }
  },

  /**
   * Downloads the trace JSON for a session.
   * @param {string} roomId
   * @param {string} sessionId
   */
  async getTrace(roomId, sessionId) {
    const res = await api.get(`/rooms/${roomId}/debug/sessions/${sessionId}/trace`);
    return res.data;
  },

  /**
   * Ends the active debug session in a room.
   * @param {string} roomId
   */
  async stopSession(roomId) {
    await api.delete(`/rooms/${roomId}/debug/session`);
  },
};
