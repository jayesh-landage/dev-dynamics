import { api } from './api.js';

export const fileService = {
  /**
   * Lists all files and folders in a room as a flat list.
   * @param {string} roomId
   */
  async listFiles(roomId) {
    const response = await api.get(`/rooms/${roomId}/files`);
    return response.data.data.files;
  },

  /**
   * Creates a new file or folder in a room.
   * @param {string} roomId
   * @param {{ name: string, type: 'file'|'folder', parentId?: string|null }} payload
   */
  async createFile(roomId, payload) {
    const response = await api.post(`/rooms/${roomId}/files`, payload);
    return response.data.data.item;
  },

  /**
   * Renames and/or moves a file or folder.
   * @param {string} roomId
   * @param {string} fileId
   * @param {{ name?: string, parentId?: string|null }} payload
   */
  async updateFile(roomId, fileId, payload) {
    const response = await api.patch(`/rooms/${roomId}/files/${fileId}`, payload);
    return response.data.data.item;
  },

  /**
   * Deletes a file or folder (and all descendants).
   * @param {string} roomId
   * @param {string} fileId
   */
  async deleteFile(roomId, fileId) {
    const response = await api.delete(`/rooms/${roomId}/files/${fileId}`);
    return response.data.data;
  },

  /**
   * Downloads the room's entire project tree as a ZIP archive.
   * @param {string} roomId
   * @param {string} [roomName]
   */
  async downloadZip(roomId, roomName) {
    const response = await api.get(`/rooms/${roomId}/files/download`, {
      responseType: 'blob',
    });
    const safeName =
      (roomName || roomId).replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || roomId;

    const blobUrl = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = `${safeName}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  },
};
