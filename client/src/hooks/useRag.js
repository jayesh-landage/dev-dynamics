import { useEffect } from 'react';
import { getSocket } from '../services/socket.js';
import { useRagStore } from '../store/ragStore.js';
import { useRoomStore } from '../store/roomStore.js';

/**
 * Subscribes to live "rag:status" updates for a room and refetches on socket reconnect.
 * @param {string} roomId
 */
export function useRag(roomId) {
  const socketStatus = useRoomStore((state) => state.socketStatus);
  const hasSocket = socketStatus !== 'disconnected';

  useEffect(() => {
    if (!roomId) return undefined;
    useRagStore.getState().fetchIndexStatus(roomId);

    return () => {
      useRagStore.getState().resetRagState();
    };
  }, [roomId]);

  useEffect(() => {
    if (!roomId || !hasSocket) return undefined;
    const socket = getSocket();
    if (!socket) return undefined;

    const store = useRagStore.getState();

    const handleConnect = () => {
      store.fetchIndexStatus(roomId);
    };
    const handleRagStatus = (payload) => {
      if (payload?.roomId === roomId) {
        store.applyRagStatus(payload);
      }
    };

    socket.on('connect', handleConnect);
    socket.on('rag:status', handleRagStatus);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('rag:status', handleRagStatus);
    };
  }, [roomId, hasSocket]);
}

