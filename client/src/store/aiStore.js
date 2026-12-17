import { create } from 'zustand';
import { aiService } from '../services/ai.service.js';
import { getSocket } from '../services/socket.js';

function getDraftKey(roomId) {
  return `devdynamics-ai-draft:${roomId}`;
}

export const useAIStore = create((set, get) => ({
  conversations: [],
  activeConversationId: null,
  messages: [],
  isLoadingConversations: false,
  isLoadingMessages: false,
  streamingMessageId: null,
  streamPhase: null,
  streamNote: null,
  lastAiError: null,
  draftByRoom: {},
  pendingQuickAction: null,
  requestOpenAITab: null,

  setRequestOpenAITab: (fn) => set({ requestOpenAITab: fn }),

  triggerQuickActionFromEditor: (payload) => {
    set({ pendingQuickAction: payload });
    get().requestOpenAITab?.();
  },

  clearPendingQuickAction: () => set({ pendingQuickAction: null }),

  getDraftForRoom: (roomId) => {
    const inMem = get().draftByRoom[roomId];
    if (inMem !== undefined) return inMem;
    try {
      return localStorage.getItem(getDraftKey(roomId)) || '';
    } catch {
      return '';
    }
  },

  setDraftForRoom: (roomId, value) => {
    try {
      if (value) localStorage.setItem(getDraftKey(roomId), value);
      else localStorage.removeItem(getDraftKey(roomId));
    } catch {
      // ignore storage errors
    }
    set((state) => ({
      draftByRoom: { ...state.draftByRoom, [roomId]: value },
    }));
  },

  fetchConversations: async (roomId) => {
    if (!roomId) return;
    set({ isLoadingConversations: true });
    try {
      const conversations = await aiService.listConversations(roomId);
      set({ conversations, isLoadingConversations: false });
      if (!get().activeConversationId && conversations.length > 0) {
        await get().selectConversation(roomId, conversations[0]._id);
      }
    } catch {
      set({ isLoadingConversations: false });
    }
  },

  selectConversation: async (roomId, conversationId) => {
    if (!roomId || !conversationId) return;
    set({ activeConversationId: conversationId, isLoadingMessages: true, lastAiError: null });
    try {
      const { messages } = await aiService.getConversationMessages(roomId, conversationId);
      const streamingMsg = messages.find((m) => m.status === 'streaming');
      set({
        messages,
        isLoadingMessages: false,
        streamingMessageId: streamingMsg ? streamingMsg._id : null,
      });
    } catch {
      set({ isLoadingMessages: false });
    }
  },

  startNewConversation: () => {
    set({
      activeConversationId: null,
      messages: [],
      streamingMessageId: null,
      streamPhase: null,
      streamNote: null,
      lastAiError: null,
    });
  },

  deleteConversation: async (roomId, conversationId) => {
    await aiService.deleteConversation(roomId, conversationId);
    set((state) => {
      const remaining = state.conversations.filter((c) => c._id !== conversationId);
      const deletingActive = state.activeConversationId === conversationId;
      return {
        conversations: remaining,
        activeConversationId: deletingActive ? null : state.activeConversationId,
        messages: deletingActive ? [] : state.messages,
      };
    });
  },

  askQuestion: async ({
    roomId,
    question,
    action = 'ask',
    currentFileId = null,
    selection = null,
    includeLastRun = true,
    includeDebugState = null,
  }) => {
    const socket = getSocket();
    if (!socket || !socket.connected) {
      throw new Error('Socket disconnected. Reconnecting...');
    }

    const activeConvId = get().activeConversationId;
    set({ lastAiError: null });

    return new Promise((resolve, reject) => {
      socket.emit(
        'ai:ask',
        {
          roomId,
          conversationId: activeConvId,
          question,
          action,
          currentFileId,
          selection,
          includeLastRun,
          includeDebugState,
        },
        (ack) => {
          if (!ack?.ok) {
            const errMsg = ack?.message || 'Failed to send AI request';
            set({ lastAiError: errMsg });
            reject(new Error(errMsg));
            return;
          }

          const { conversationId, messageId } = ack;
          const now = new Date().toISOString();
          const userMsg = {
            _id: `local-user-${messageId}`,
            conversationId,
            roomId,
            role: 'user',
            content: question,
            action,
            status: 'complete',
            createdAt: now,
          };
          const assistantMsg = {
            _id: messageId,
            conversationId,
            roomId,
            role: 'assistant',
            content: '',
            action,
            citations: [],
            edits: [],
            status: 'streaming',
            usage: { inputTokens: 0, outputTokens: 0 },
            createdAt: now,
          };

          set((state) => {
            const exists = state.conversations.some((c) => c._id === conversationId);
            const updatedConvs = exists
              ? state.conversations.map((c) =>
                  c._id === conversationId ? { ...c, updatedAt: now } : c
                )
              : [
                  {
                    _id: conversationId,
                    roomId,
                    title: question.slice(0, 60),
                    createdAt: now,
                    updatedAt: now,
                  },
                  ...state.conversations,
                ];

            return {
              conversations: updatedConvs,
              activeConversationId: conversationId,
              messages: [...state.messages, userMsg, assistantMsg],
              streamingMessageId: messageId,
              streamPhase: 'retrieving',
              streamNote: null,
            };
          });

          resolve(ack);
        }
      );
    });
  },

  stopGeneration: (roomId) => {
    const socket = getSocket();
    const messageId = get().streamingMessageId;
    if (socket && messageId) {
      socket.emit('ai:stop', { roomId, messageId });
    }
  },

  applyAiStatus: ({ messageId, phase, note }) => {
    if (get().streamingMessageId !== messageId) return;
    set({ streamPhase: phase, streamNote: note || null });
  },

  applyAiToken: ({ messageId, text }) => {
    set((state) => ({
      messages: state.messages.map((m) =>
        m._id === messageId ? { ...m, content: (m.content || '') + text } : m
      ),
    }));
  },

  applyAiCitations: ({ messageId, citations }) => {
    set((state) => ({
      messages: state.messages.map((m) =>
        m._id === messageId ? { ...m, citations: citations || [] } : m
      ),
    }));
  },

  applyAiEdit: ({ messageId, edit }) => {
    set((state) => ({
      messages: state.messages.map((m) => {
        if (m._id !== messageId) return m;
        const exists = (m.edits || []).some((e) => e.editId === edit.editId);
        return exists ? m : { ...m, edits: [...(m.edits || []), edit] };
      }),
    }));
  },

  applyAiDone: ({ messageId, usage, status }) => {
    set((state) => ({
      streamingMessageId: state.streamingMessageId === messageId ? null : state.streamingMessageId,
      streamPhase: null,
      streamNote: null,
      messages: state.messages.map((m) =>
        m._id === messageId ? { ...m, status: status || 'complete', usage: usage || m.usage } : m
      ),
    }));
  },

  applyAiError: ({ messageId, message }) => {
    set((state) => ({
      streamingMessageId: state.streamingMessageId === messageId ? null : state.streamingMessageId,
      streamPhase: null,
      streamNote: null,
      lastAiError: message,
      messages: state.messages.map((m) =>
        m._id === messageId ? { ...m, status: 'error', errorMessage: message } : m
      ),
    }));
  },

  setEditStatus: async (roomId, editId, status) => {
    const res = await aiService.updateEditStatus(roomId, editId, status);
    set((state) => ({
      messages: state.messages.map((m) =>
        m._id === res.messageId
          ? {
              ...m,
              edits: (m.edits || []).map((e) =>
                e.editId === editId ? { ...e, status: res.edit.status } : e
              ),
            }
          : m
      ),
    }));
    return res;
  },

  shareToChat: async (roomId, messageId) => {
    return aiService.shareMessageToChat(roomId, messageId);
  },

  resetAiState: () =>
    set({
      conversations: [],
      activeConversationId: null,
      messages: [],
      isLoadingConversations: false,
      isLoadingMessages: false,
      streamingMessageId: null,
      streamPhase: null,
      streamNote: null,
      lastAiError: null,
      pendingQuickAction: null,
    }),
}));
