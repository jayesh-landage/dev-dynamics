import { create } from 'zustand';
import { chatService } from '../services/chat.service.js';

function mergeChronological(existing = [], incomingNewestFirst = []) {
  const byId = new Map();

  for (const msg of existing) {
    const key = msg._id || msg.tempId;
    if (key) byId.set(key, msg);
  }

  for (const msg of incomingNewestFirst) {
    if (msg._id) {
      byId.set(msg._id, msg);
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

export const useChatStore = create((set, get) => ({
  messagesByRoom: {},
  hasMoreByRoom: {},
  isLoadingByRoom: {},
  isLoadingMoreByRoom: {},
  typingUsersByRoom: {},
  unreadCount: 0,
  isChatTabActive: false,

  setChatTabActive: (active) => {
    set((state) => ({
      isChatTabActive: active,
      unreadCount: active ? 0 : state.unreadCount,
    }));
  },

  resetUnread: () => set({ unreadCount: 0 }),

  fetchInitialMessages: async (roomId) => {
    if (!roomId) return;
    set((state) => ({
      isLoadingByRoom: { ...state.isLoadingByRoom, [roomId]: true },
    }));

    try {
      const { messages, hasMore } = await chatService.listMessages(roomId, { limit: 30 });
      set((state) => ({
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: mergeChronological(state.messagesByRoom[roomId] || [], messages),
        },
        hasMoreByRoom: { ...state.hasMoreByRoom, [roomId]: hasMore },
        isLoadingByRoom: { ...state.isLoadingByRoom, [roomId]: false },
      }));
    } catch (error) {
      set((state) => ({
        isLoadingByRoom: { ...state.isLoadingByRoom, [roomId]: false },
      }));
      throw error;
    }
  },

  fetchOlderMessages: async (roomId) => {
    const state = get();
    if (state.isLoadingMoreByRoom[roomId] || state.hasMoreByRoom[roomId] === false) {
      return [];
    }

    const current = state.messagesByRoom[roomId] || [];
    const oldest = current.find((m) => Boolean(m._id));
    if (!oldest) return [];

    set((s) => ({
      isLoadingMoreByRoom: { ...s.isLoadingMoreByRoom, [roomId]: true },
    }));

    try {
      const { messages, hasMore } = await chatService.listMessages(roomId, {
        before: oldest._id,
        limit: 30,
      });
      set((s) => ({
        messagesByRoom: {
          ...s.messagesByRoom,
          [roomId]: mergeChronological(s.messagesByRoom[roomId] || [], messages),
        },
        hasMoreByRoom: { ...s.hasMoreByRoom, [roomId]: hasMore },
        isLoadingMoreByRoom: { ...s.isLoadingMoreByRoom, [roomId]: false },
      }));
      return messages;
    } catch (error) {
      set((s) => ({
        isLoadingMoreByRoom: { ...s.isLoadingMoreByRoom, [roomId]: false },
      }));
      throw error;
    }
  },

  refreshLatestMessages: async (roomId) => {
    if (!roomId) return;
    try {
      const { messages } = await chatService.listMessages(roomId, { limit: 30 });
      set((state) => ({
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: mergeChronological(state.messagesByRoom[roomId] || [], messages),
        },
      }));
    } catch {
      // Ignore silent reconnect refresh errors
    }
  },

  addOptimisticMessage: (roomId, tempMessage) => {
    set((state) => {
      const current = state.messagesByRoom[roomId] || [];
      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: [...current, tempMessage],
        },
      };
    });
  },

  resolveOptimisticMessage: (roomId, tempId, serverMessage) => {
    set((state) => {
      const current = state.messagesByRoom[roomId] || [];
      const alreadyHasServerId = current.some((m) => m._id === serverMessage._id);

      let next;
      if (alreadyHasServerId) {
        // Broadcast arrived before ack: remove the optimistic placeholder
        next = current.filter((m) => m.tempId !== tempId);
      } else {
        const hadTemp = current.some((m) => m.tempId === tempId);
        next = hadTemp
          ? current.map((m) => (m.tempId === tempId ? serverMessage : m))
          : [...current, serverMessage];
      }

      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: next,
        },
      };
    });
  },

  failOptimisticMessage: (roomId, tempId, errorMessage) => {
    set((state) => {
      const current = state.messagesByRoom[roomId] || [];
      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: current.map((m) =>
            m.tempId === tempId ? { ...m, status: 'failed', errorMessage } : m
          ),
        },
      };
    });
  },

  receiveMessage: (roomId, message, currentUserId) => {
    set((state) => {
      const current = state.messagesByRoom[roomId] || [];
      const exists = current.some((m) => m._id === message._id);
      if (exists) return state;

      const isSelf = message.sender?._id === currentUserId;
      const isSystem = message.type === 'system';
      const shouldIncrementUnread =
        !isSelf && !isSystem && (!state.isChatTabActive || document.hidden);

      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: mergeChronological(current, [message]),
        },
        unreadCount: shouldIncrementUnread ? state.unreadCount + 1 : state.unreadCount,
      };
    });
  },

  applyEditedMessage: (roomId, message) => {
    set((state) => {
      const current = state.messagesByRoom[roomId] || [];
      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: current.map((m) => (m._id === message._id ? message : m)),
        },
      };
    });
  },

  applyDeletedMessage: (roomId, messageId) => {
    set((state) => {
      const current = state.messagesByRoom[roomId] || [];
      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: current.map((m) =>
            m._id === messageId
              ? {
                  ...m,
                  text: 'This message was deleted',
                  language: undefined,
                  reactions: [],
                  deletedAt: new Date().toISOString(),
                }
              : m
          ),
        },
      };
    });
  },

  applyReactionUpdate: (roomId, messageId, reactions) => {
    set((state) => {
      const current = state.messagesByRoom[roomId] || [];
      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: current.map((m) => (m._id === messageId ? { ...m, reactions } : m)),
        },
      };
    });
  },

  setTypingUser: (roomId, { userId, name, isTyping }) => {
    set((state) => {
      const current = state.typingUsersByRoom[roomId] || [];
      const filtered = current.filter((u) => u.userId !== userId);
      const next = isTyping ? [...filtered, { userId, name }] : filtered;

      return {
        typingUsersByRoom: {
          ...state.typingUsersByRoom,
          [roomId]: next,
        },
      };
    });
  },

  clearRoomChat: (roomId) => {
    set((state) => {
      const nextMessages = { ...state.messagesByRoom };
      const nextTyping = { ...state.typingUsersByRoom };
      delete nextMessages[roomId];
      delete nextTyping[roomId];
      return {
        messagesByRoom: nextMessages,
        typingUsersByRoom: nextTyping,
        unreadCount: 0,
        isChatTabActive: false,
      };
    });
  },
}));

