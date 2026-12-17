import { useMemo } from 'react';
import { useRoomStore } from '../store/roomStore.js';

/**
 * Combines room members with live Socket.IO online presence, sorting online users first.
 */
export function usePresence() {
  const currentRoom = useRoomStore((state) => state.currentRoom);
  const onlineUsers = useRoomStore((state) => state.onlineUsers);

  const sortedMembers = useMemo(() => {
    const members = currentRoom?.members || [];
    const onlineIds = new Set(onlineUsers.map((u) => u.userId));

    return members
      .map((member) => ({
        ...member,
        isOnline: onlineIds.has(member.userId),
      }))
      .sort((a, b) => {
        if (a.isOnline !== b.isOnline) {
          return a.isOnline ? -1 : 1;
        }
        if (a.role === 'owner' && b.role !== 'owner') return -1;
        if (b.role === 'owner' && a.role !== 'owner') return 1;
        return (a.name || '').localeCompare(b.name || '');
      });
  }, [currentRoom?.members, onlineUsers]);

  return {
    onlineUsers,
    sortedMembers,
    onlineCount: onlineUsers.length,
  };
}

