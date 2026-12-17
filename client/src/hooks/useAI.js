import { useEffect } from 'react';
import { getSocket } from '../services/socket.js';
import { useAIStore } from '../store/aiStore.js';
import { useRoomStore } from '../store/roomStore.js';

/**
 * Subscribes to private ai:* Socket.IO streaming events for the current user in a room.
 * Refetches active conversation messages on reconnect so completed generations appear.
 * @param {string} roomId
 */
export function useAI(roomId) {
  const socketStatus = useRoomStore((state) => state.socketStatus);
  const hasSocket = socketStatus !== 'disconnected';

  useEffect(() => {
    if (!roomId) return undefined;
    useAIStore.getState().fetchConversations(roomId);

    return () => {
      useAIStore.getState().resetAiState();
    };
  }, [roomId]);

  useEffect(() => {
    if (!roomId || !hasSocket) return undefined;
    const socket = getSocket();
    if (!socket) return undefined;

    const store = useAIStore.getState();

    const handleConnect = () => {
      const convId = useAIStore.getState().activeConversationId;
      if (convId) {
        useAIStore.getState().selectConversation(roomId, convId);
      } else {
        useAIStore.getState().fetchConversations(roomId);
      }
    };

    const onStatus = (payload) => store.applyAiStatus(payload);
    const onToken = (payload) => store.applyAiToken(payload);
    const onCitations = (payload) => store.applyAiCitations(payload);
    const onEdit = (payload) => store.applyAiEdit(payload);
    const onDone = (payload) => store.applyAiDone(payload);
    const onError = (payload) => store.applyAiError(payload);

    socket.on('connect', handleConnect);
    socket.on('ai:status', onStatus);
    socket.on('ai:token', onToken);
    socket.on('ai:citations', onCitations);
    socket.on('ai:edit', onEdit);
    socket.on('ai:done', onDone);
    socket.on('ai:error', onError);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('ai:status', onStatus);
      socket.off('ai:token', onToken);
      socket.off('ai:citations', onCitations);
      socket.off('ai:edit', onEdit);
      socket.off('ai:done', onDone);
      socket.off('ai:error', onError);
    };
  }, [roomId, hasSocket]);
}
