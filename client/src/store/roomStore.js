import { create } from 'zustand';
import { roomService } from '../services/room.service.js';
import { userService } from '../services/user.service.js';

export const useRoomStore = create((set, get) => ({
  rooms: [],
  hasMoreRooms: false,
  roomsPage: 1,
  isLoadingRooms: false,
  currentRoom: null,
  roomFiles: [],
  isLoadingRoom: false,
  onlineUsers: [],
  socketStatus: 'disconnected',

  setSocketStatus: (socketStatus) => set({ socketStatus }),
  setRoomFiles: (roomFiles) => set({ roomFiles }),

  fetchRooms: async (opts = {}) => {
    const { search = '', filter = 'all', sort = 'updated', page = 1, append = false } =
      typeof opts === 'string' ? { search: opts } : opts;
    set({ isLoadingRooms: true });
    try {
      const data = await roomService.listRooms({ search, filter, sort, page });
      const incoming = data?.rooms || [];
      set((state) => ({
        rooms: append ? [...state.rooms, ...incoming] : incoming,
        hasMoreRooms: Boolean(data?.hasMore),
        roomsPage: data?.page || page,
        isLoadingRooms: false,
      }));
      return incoming;
    } catch (error) {
      set({ isLoadingRooms: false });
      throw error;
    }
  },

  toggleFavorite: async (roomId) => {
    const room = get().rooms.find((r) => r.roomId === roomId);
    const nextFav = !room?.isFavorite;
    set((state) => ({
      rooms: state.rooms.map((r) =>
        r.roomId === roomId ? { ...r, isFavorite: nextFav } : r
      ),
    }));
    try {
      if (nextFav) {
        await userService.addFavorite(roomId);
      } else {
        await userService.removeFavorite(roomId);
      }
      return nextFav;
    } catch (error) {
      set((state) => ({
        rooms: state.rooms.map((r) =>
          r.roomId === roomId ? { ...r, isFavorite: !nextFav } : r
        ),
      }));
      throw error;
    }
  },

  duplicateRoom: async (roomId) => {
    const room = await roomService.duplicateRoom(roomId);
    set((state) => ({
      rooms: [room, ...state.rooms],
    }));
    return room;
  },

  createRoom: async (payload) => {
    const room = await roomService.createRoom(payload);
    set((state) => ({
      rooms: [room, ...state.rooms],
    }));
    return room;
  },

  fetchRoom: async (roomId) => {
    set({ isLoadingRoom: true });
    try {
      const room = await roomService.getRoom(roomId);
      set({ currentRoom: room, isLoadingRoom: false });
      return room;
    } catch (error) {
      set({ isLoadingRoom: false });
      throw error;
    }
  },

  joinRoom: async (roomId, password) => {
    const room = await roomService.joinRoom(roomId, password);
    set((state) => {
      const exists = state.rooms.some((r) => r.roomId === room.roomId);
      return {
        currentRoom: room,
        rooms: exists
          ? state.rooms.map((r) => (r.roomId === room.roomId ? room : r))
          : [room, ...state.rooms],
      };
    });
    return room;
  },

  leaveRoom: async (roomId) => {
    await roomService.leaveRoom(roomId);
    set((state) => ({
      currentRoom: state.currentRoom?.roomId === roomId ? null : state.currentRoom,
      onlineUsers: state.currentRoom?.roomId === roomId ? [] : state.onlineUsers,
      rooms: state.rooms.filter((r) => r.roomId !== roomId),
    }));
  },

  updateRoom: async (roomId, payload) => {
    const updated = await roomService.updateRoom(roomId, payload);
    set((state) => ({
      currentRoom: state.currentRoom?.roomId === roomId ? updated : state.currentRoom,
      rooms: state.rooms.map((r) => (r.roomId === roomId ? updated : r)),
    }));
    return updated;
  },

  changeMemberRole: async (roomId, userId, role) => {
    const updated = await roomService.changeMemberRole(roomId, userId, role);
    set((state) => ({
      currentRoom: state.currentRoom?.roomId === roomId ? updated : state.currentRoom,
    }));
    return updated;
  },

  kickMember: async (roomId, userId) => {
    const updated = await roomService.kickMember(roomId, userId);
    set((state) => ({
      currentRoom: state.currentRoom?.roomId === roomId ? updated : state.currentRoom,
    }));
    return updated;
  },

  deleteRoom: async (roomId) => {
    await roomService.deleteRoom(roomId);
    set((state) => ({
      currentRoom: state.currentRoom?.roomId === roomId ? null : state.currentRoom,
      onlineUsers: state.currentRoom?.roomId === roomId ? [] : state.onlineUsers,
      rooms: state.rooms.filter((r) => r.roomId !== roomId),
    }));
  },

  clearCurrentRoom: () =>
    set({ currentRoom: null, roomFiles: [], onlineUsers: [], isLoadingRoom: false }),

  setOnlineUsers: (roomId, onlineUsers) =>
    set((state) => {
      if (state.currentRoom?.roomId !== roomId) return state;
      return { onlineUsers };
    }),

  applyMemberJoined: (roomId, user) =>
    set((state) => {
      if (state.currentRoom?.roomId !== roomId) return state;
      const alreadyExists = state.currentRoom.members.some((m) => m.userId === user.userId);
      if (alreadyExists) return state;

      const updatedMembers = [...state.currentRoom.members, user];
      return {
        currentRoom: {
          ...state.currentRoom,
          members: updatedMembers,
          memberCount: updatedMembers.length,
        },
      };
    }),

  applyMemberLeft: (roomId, userId) =>
    set((state) => {
      if (state.currentRoom?.roomId !== roomId) return state;
      const updatedMembers = state.currentRoom.members.filter((m) => m.userId !== userId);
      return {
        currentRoom: {
          ...state.currentRoom,
          members: updatedMembers,
          memberCount: updatedMembers.length,
        },
        onlineUsers: state.onlineUsers.filter((u) => u.userId !== userId),
      };
    }),

  applyMemberRoleChanged: (roomId, userId, role, currentUserId) =>
    set((state) => {
      if (state.currentRoom?.roomId !== roomId) return state;
      const updatedMembers = state.currentRoom.members.map((m) =>
        m.userId === userId ? { ...m, role } : m
      );
      return {
        currentRoom: {
          ...state.currentRoom,
          members: updatedMembers,
          myRole: userId === currentUserId ? role : state.currentRoom.myRole,
        },
      };
    }),

  applyRoomUpdated: (roomId, roomData) =>
    set((state) => {
      if (state.currentRoom?.roomId !== roomId) return state;
      return {
        currentRoom: {
          ...state.currentRoom,
          ...roomData,
          myRole: state.currentRoom.myRole,
        },
      };
    }),

  applyRoomDeleted: (roomId) =>
    set((state) => ({
      currentRoom: state.currentRoom?.roomId === roomId ? null : state.currentRoom,
      onlineUsers: state.currentRoom?.roomId === roomId ? [] : state.onlineUsers,
      rooms: state.rooms.filter((r) => r.roomId !== roomId),
    })),
}));

