import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { getSocket } from '../services/socket.js';
import { useAuthStore } from '../store/authStore.js';
import { useFileStore } from '../store/fileStore.js';
import { useRoomStore } from '../store/roomStore.js';

/**
 * Loads a room, subscribes to Socket.IO room lifecycle and presence events,
 * and emits room:join / room:leave automatically.
 * @param {string} roomId
 */
export function useRoom(roomId) {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const currentUserId = user?._id || user?.id;

  const currentRoom = useRoomStore((state) => state.currentRoom);
  const isLoadingRoom = useRoomStore((state) => state.isLoadingRoom);
  const socketStatus = useRoomStore((state) => state.socketStatus);
  const fetchRoom = useRoomStore((state) => state.fetchRoom);
  const clearCurrentRoom = useRoomStore((state) => state.clearCurrentRoom);

  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    setNotFound(false);

    async function load() {
      try {
        await fetchRoom(roomId);
      } catch (error) {
        if (!active) return;
        const status = error.response?.status;
        const data = error.response?.data;

        if (status === 403 && data?.requiresJoin) {
          navigate(`/join/${roomId}`, { replace: true });
          return;
        }
        if (status === 404) {
          setNotFound(true);
          return;
        }

        toast.error(data?.message || 'Failed to load room');
        navigate('/dashboard', { replace: true });
      }
    }

    load();

    return () => {
      active = false;
      clearCurrentRoom();
      useFileStore.getState().clearFiles();
    };
  }, [roomId, fetchRoom, clearCurrentRoom, navigate]);

  const isMemberLoaded = currentRoom?.roomId === roomId;
  const hasSocket = socketStatus !== 'disconnected';

  useEffect(() => {
    if (!isMemberLoaded || !hasSocket) return undefined;

    const socket = getSocket();
    if (!socket) return undefined;

    const store = useRoomStore.getState();

    const emitJoin = () => {
      socket.emit('room:join', { roomId });
      useFileStore.getState().fetchFiles(roomId).catch(() => {});
    };

    const handleRoomJoined = (payload) => {
      if (payload?.roomId === roomId) {
        store.setOnlineUsers(roomId, payload.onlineUsers || []);
      }
    };

    const handlePresenceUpdate = (payload) => {
      if (payload?.roomId === roomId) {
        store.setOnlineUsers(roomId, payload.onlineUsers || []);
      }
    };

    const handleMemberJoined = (payload) => {
      if (payload?.roomId === roomId && payload.user) {
        store.applyMemberJoined(roomId, payload.user);
      }
    };

    const handleMemberLeft = (payload) => {
      if (payload?.roomId === roomId && payload.userId) {
        store.applyMemberLeft(roomId, payload.userId);
      }
    };

    const handleRoleChanged = (payload) => {
      if (payload?.roomId === roomId && payload.userId && payload.role) {
        store.applyMemberRoleChanged(roomId, payload.userId, payload.role, currentUserId);
        if (payload.userId === currentUserId) {
          toast(`Your role was changed to ${payload.role}`, { icon: '🛡️' });
        }
      }
    };

    const handleMemberKicked = (payload) => {
      if (payload?.roomId !== roomId) return;
      if (payload.userId === currentUserId) {
        store.clearCurrentRoom();
        toast.error('You have been removed from this room by the owner');
        navigate('/dashboard', { replace: true });
      } else {
        store.applyMemberLeft(roomId, payload.userId);
      }
    };

    const handleRoomUpdated = (payload) => {
      if (payload?.roomId === roomId && payload.room) {
        store.applyRoomUpdated(roomId, payload.room);
      }
    };

    const handleRoomDeleted = (payload) => {
      if (payload?.roomId === roomId) {
        store.applyRoomDeleted(roomId);
        toast('This room has been deleted by the owner', { icon: '🗑️' });
        navigate('/dashboard', { replace: true });
      }
    };

    const handleRoomError = (payload) => {
      if (payload?.message) {
        toast.error(payload.message);
      }
    };

    const handleFilesChanged = (payload) => {
      useFileStore.getState().applyFilesChanged(payload, currentUserId);
    };

    socket.on('connect', emitJoin);
    socket.on('room:joined', handleRoomJoined);
    socket.on('presence:update', handlePresenceUpdate);
    socket.on('member:joined', handleMemberJoined);
    socket.on('member:left', handleMemberLeft);
    socket.on('member:role-changed', handleRoleChanged);
    socket.on('member:kicked', handleMemberKicked);
    socket.on('room:updated', handleRoomUpdated);
    socket.on('room:deleted', handleRoomDeleted);
    socket.on('room:error', handleRoomError);
    socket.on('files:changed', handleFilesChanged);

    if (socket.connected) {
      socket.emit('room:join', { roomId });
    }

    return () => {
      socket.emit('room:leave', { roomId });
      socket.off('connect', emitJoin);
      socket.off('room:joined', handleRoomJoined);
      socket.off('presence:update', handlePresenceUpdate);
      socket.off('member:joined', handleMemberJoined);
      socket.off('member:left', handleMemberLeft);
      socket.off('member:role-changed', handleRoleChanged);
      socket.off('member:kicked', handleMemberKicked);
      socket.off('room:updated', handleRoomUpdated);
      socket.off('room:deleted', handleRoomDeleted);
      socket.off('room:error', handleRoomError);
      socket.off('files:changed', handleFilesChanged);
    };
  }, [isMemberLoaded, hasSocket, roomId, currentUserId, navigate]);

  return {
    room: currentRoom,
    isLoading: isLoadingRoom,
    notFound,
    socketStatus,
  };
}
