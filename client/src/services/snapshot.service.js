import { api } from './api.js';

export const snapshotService = {
  async listSnapshots(roomId) {
    const res = await api.get(`/rooms/${roomId}/snapshots`);
    return res.data.data.snapshots;
  },

  async createSnapshot(roomId, label) {
    const res = await api.post(`/rooms/${roomId}/snapshots`, { label });
    return res.data.data.snapshot;
  },

  async getSnapshot(roomId, snapshotId) {
    const res = await api.get(`/rooms/${roomId}/snapshots/${snapshotId}`);
    return res.data.data.snapshot;
  },

  async restoreSnapshot(roomId, snapshotId, { mode, paths }) {
    const res = await api.post(`/rooms/${roomId}/snapshots/${snapshotId}/restore`, {
      mode,
      paths,
    });
    return res.data.data;
  },

  async deleteSnapshot(roomId, snapshotId) {
    await api.delete(`/rooms/${roomId}/snapshots/${snapshotId}`);
  },

  getDownloadUrl(roomId, snapshotId) {
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
    return `${base}/rooms/${roomId}/snapshots/${snapshotId}/download`;
  },
};
