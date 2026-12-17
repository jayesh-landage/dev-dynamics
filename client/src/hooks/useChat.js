import { useCallback, useEffect } from 'react';
import toast from 'react-hot-toast';
import { chatService } from '../services/chat.service.js';
import { getSocket } from '../services/socket.js';
import { useAuthStore } from '../store/authStore.js';
import { useChatStore } from '../store/chatStore.js';
import { useRoomStore } from '../store/roomStore.js';

const EMPTY_ARRAY = [];

/**
 * Manages chat history loading, Socket.IO chat subscriptions, optimistic sends,
 * reconnect catch-up, and unread document.title updates for a room.
 * @param {string} roomId
 */
export function useChat(roomId) {
  const user = useAuthStore((state) => state.user);
  const currentUserId = user?._id || user?.id;
  const socketStatus = useRoomStore((state) => state.socketStatus);
  const hasSocket = socketStatus !== 'disconnected';

  const messages = useChatStore((state) => state.messagesByRoom[roomId] || EMPTY_ARRAY);
  const hasMore = useChatStore((state) => Boolean(state.hasMoreByRoom[roomId]));
  const isLoading = useChatStore((state) => Boolean(state.isLoadingByRoom[roomId]));
  const isLoadingMore = useChatStore((state) => Boolean(state.isLoadingMoreByRoom[roomId]));
  const typingUsers = useChatStore((state) => state.typingUsersByRoom[roomId] || EMPTY_ARRAY);
  const unreadCount = useChatStore((state) => state.unreadCount);
  const isChatTabActive = useChatStore((state) => state.isChatTabActive);

  // Initial load on room mount
  useEffect(() => {
    if (!roomId) return undefined;
    useChatStore
      .getState()
      .fetchInitialMessages(roomId)
      .catch(() => {
        toast.error('Failed to load chat messages');
      });

    return () => {
      useChatStore.getState().clearRoomChat(roomId);
    };
  }, [roomId]);

  // Subscribe to realtime chat events and reconnect catch-up
  useEffect(() => {
    if (!roomId || !hasSocket) return undefined;
    const socket = getSocket();
    if (!socket) return undefined;

    const store = useChatStore.getState();

    const handleConnect = () => {
      store.refreshLatestMessages(roomId);
    };
    const handleChatMessage = (payload) => {
      if (payload?.roomId === roomId && payload.message) {
        store.receiveMessage(roomId, payload.message, currentUserId);
      }
    };
    const handleChatTyping = (payload) => {
      if (payload?.roomId === roomId && payload.userId !== currentUserId) {
        store.setTypingUser(roomId, payload);
      }
    };
    const handleChatReaction = (payload) => {
      if (payload?.roomId === roomId && payload.messageId) {
        store.applyReactionUpdate(roomId, payload.messageId, payload.reactions || []);
      }
    };
    const handleChatEdited = (payload) => {
      if (payload?.roomId === roomId && payload.message) {
        store.applyEditedMessage(roomId, payload.message);
      }
    };
    const handleChatDeleted = (payload) => {
      if (payload?.roomId === roomId && payload.messageId) {
        store.applyDeletedMessage(roomId, payload.messageId);
      }
    };

    socket.on('connect', handleConnect);
    socket.on('chat:message', handleChatMessage);
    socket.on('chat:typing', handleChatTyping);
    socket.on('chat:reaction', handleChatReaction);
    socket.on('chat:edited', handleChatEdited);
    socket.on('chat:deleted', handleChatDeleted);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('chat:message', handleChatMessage);
      socket.off('chat:typing', handleChatTyping);
      socket.off('chat:reaction', handleChatReaction);
      socket.off('chat:edited', handleChatEdited);
      socket.off('chat:deleted', handleChatDeleted);
    };
  }, [roomId, hasSocket, currentUserId]);

  // Update browser tab title with unread count while hidden, and reset on focus if Chat is open
  useEffect(() => {
    const syncTitleAndFocus = () => {
      const state = useChatStore.getState();
      if (!document.hidden && state.isChatTabActive && state.unreadCount > 0) {
        state.resetUnread();
      }
      const count = useChatStore.getState().unreadCount;
      document.title =
        count > 0 && document.hidden
          ? `(${count}) DevDynamics`
          : 'DevDynamics — Code together. In real time.';
    };

    syncTitleAndFocus();
    document.addEventListener('visibilitychange', syncTitleAndFocus);
    window.addEventListener('focus', syncTitleAndFocus);
    return () => {
      document.removeEventListener('visibilitychange', syncTitleAndFocus);
      window.removeEventListener('focus', syncTitleAndFocus);
      document.title = 'DevDynamics — Code together. In real time.';
    };
  }, [unreadCount, isChatTabActive]);

  const sendMessage = useCallback(
    ({ text, type = 'text', language, existingTempId } = {}) => {
      const socket = getSocket();
      const store = useChatStore.getState();
      const tempId =
        existingTempId || `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      if (!existingTempId) {
        store.addOptimisticMessage(roomId, {
          tempId,
          roomId,
          type,
          text,
          language: type === 'code' ? language : undefined,
          sender: user
            ? {
                _id: currentUserId,
                name: user.name,
                avatar: user.avatar || '',
                color: user.color,
              }
            : null,
          reactions: [],
          status: 'sending',
          createdAt: new Date().toISOString(),
        });
      }

      if (!socket || !socket.connected) {
        store.failOptimisticMessage(roomId, tempId, 'Not connected to chat');
        return;
      }

      socket.emit('chat:send', { roomId, text, type, language, tempId }, (ack) => {
        if (ack?.ok && ack.message) {
          store.resolveOptimisticMessage(roomId, tempId, ack.message);
        } else {
          const errMsg = ack?.error || 'Failed to send message';
          store.failOptimisticMessage(roomId, tempId, errMsg);
          toast.error(errMsg);
        }
      });
    },
    [roomId, user, currentUserId]
  );

  const retryMessage = useCallback(
    (failedMsg) => {
      useChatStore.setState((state) => ({
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: (state.messagesByRoom[roomId] || []).map((m) =>
            m.tempId === failedMsg.tempId
              ? { ...m, status: 'sending', errorMessage: undefined }
              : m
          ),
        },
      }));
      sendMessage({
        text: failedMsg.text,
        type: failedMsg.type,
        language: failedMsg.language,
        existingTempId: failedMsg.tempId,
      });
    },
    [roomId, sendMessage]
  );

  const emitTyping = useCallback(
    (isTyping) => {
      const socket = getSocket();
      if (socket?.connected) {
        socket.emit('chat:typing', { roomId, isTyping });
      }
    },
    [roomId]
  );

  const toggleReaction = useCallback(
    (messageId, emoji) => {
      const socket = getSocket();
      if (!socket?.connected) {
        toast.error('Cannot react while disconnected');
        return;
      }
      socket.emit('chat:react', { roomId, messageId, emoji });
    },
    [roomId]
  );

  const editMessage = useCallback(
    async (messageId, text) => {
      const updated = await chatService.editMessage(roomId, messageId, text);
      useChatStore.getState().applyEditedMessage(roomId, updated);
      return updated;
    },
    [roomId]
  );

  const deleteMessage = useCallback(
    async (messageId) => {
      await chatService.deleteMessage(roomId, messageId);
      useChatStore.getState().applyDeletedMessage(roomId, messageId);
    },
    [roomId]
  );

  const loadOlder = useCallback(() => {
    return useChatStore.getState().fetchOlderMessages(roomId);
  }, [roomId]);

  return {
    messages,
    hasMore,
    isLoading,
    isLoadingMore,
    typingUsers,
    unreadCount,
    isConnected: socketStatus === 'connected',
    sendMessage,
    retryMessage,
    emitTyping,
    toggleReaction,
    editMessage,
    deleteMessage,
    loadOlder,
  };
}

