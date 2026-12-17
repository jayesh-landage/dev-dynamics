import { api } from './api.js';

export const aiService = {
  async listConversations(roomId) {
    const res = await api.get(`/rooms/${roomId}/ai/conversations`);
    return res.data.data.conversations;
  },

  async getConversationMessages(roomId, conversationId) {
    const res = await api.get(`/rooms/${roomId}/ai/conversations/${conversationId}/messages`);
    return res.data.data;
  },

  async deleteConversation(roomId, conversationId) {
    await api.delete(`/rooms/${roomId}/ai/conversations/${conversationId}`);
  },

  async updateEditStatus(roomId, editId, status) {
    const res = await api.post(`/rooms/${roomId}/ai/edits/${editId}/status`, { status });
    return res.data.data;
  },

  async shareMessageToChat(roomId, messageId) {
    const res = await api.post(`/rooms/${roomId}/ai/messages/${messageId}/share`);
    return res.data.data.message;
  },
};
