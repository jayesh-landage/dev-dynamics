/**
 * Tracks online user presence per room in memory.
 * Designed with a narrow interface so it can later be swapped for a Redis adapter/store.
 *
 * Structure: Map<roomId, Map<userId, { user: { userId, name, avatar, color }, sockets: Set<string> }>>
 */
const roomPresence = new Map();

/**
 * Registers a socket connection for a user in a room.
 * A user with multiple open tabs/sockets is counted once.
 * @param {string} roomId
 * @param {string} socketId
 * @param {{ userId: string, name: string, avatar?: string, color: string }} user
 * @returns {Array<{ userId: string, name: string, avatar: string, color: string }>} Current online users
 */
export function addUser(roomId, socketId, user) {
  if (!roomPresence.has(roomId)) {
    roomPresence.set(roomId, new Map());
  }

  const usersMap = roomPresence.get(roomId);
  const userId = String(user.userId);
  const existing = usersMap.get(userId);

  if (existing) {
    existing.sockets.add(socketId);
    existing.user = {
      userId,
      name: user.name,
      avatar: user.avatar || '',
      color: user.color,
    };
  } else {
    usersMap.set(userId, {
      user: {
        userId,
        name: user.name,
        avatar: user.avatar || '',
        color: user.color,
      },
      sockets: new Set([socketId]),
    });
  }

  return getOnlineUsers(roomId);
}

/**
 * Removes a socket from a room's presence map.
 * The user goes offline only when their last active socket disconnects.
 * @param {string} roomId
 * @param {string} socketId
 * @returns {{ removedUserId: string|null, onlineUsers: Array<{ userId: string, name: string, avatar: string, color: string }> }}
 */
export function removeSocket(roomId, socketId) {
  const usersMap = roomPresence.get(roomId);
  if (!usersMap) {
    return { removedUserId: null, onlineUsers: [] };
  }

  let removedUserId = null;

  for (const [userId, entry] of usersMap.entries()) {
    if (entry.sockets.has(socketId)) {
      entry.sockets.delete(socketId);
      if (entry.sockets.size === 0) {
        usersMap.delete(userId);
        removedUserId = userId;
      }
      break;
    }
  }

  if (usersMap.size === 0) {
    roomPresence.delete(roomId);
  }

  return {
    removedUserId,
    onlineUsers: getOnlineUsers(roomId),
  };
}

/**
 * Removes a socket from every room it was participating in (used on disconnect).
 * @param {string} socketId
 * @returns {Array<{ roomId: string, removedUserId: string|null, onlineUsers: Array<object> }>}
 */
export function removeSocketFromAllRooms(socketId) {
  const updates = [];

  for (const [roomId, usersMap] of roomPresence.entries()) {
    let found = false;
    for (const entry of usersMap.values()) {
      if (entry.sockets.has(socketId)) {
        found = true;
        break;
      }
    }
    if (found) {
      const result = removeSocket(roomId, socketId);
      updates.push({ roomId, ...result });
    }
  }

  return updates;
}

/**
 * Removes all sockets of a specific user from a room (e.g., when kicked or leaving).
 * @param {string} roomId
 * @param {string} userId
 * @returns {Array<object>} Updated online users
 */
export function removeUserFromRoom(roomId, userId) {
  const usersMap = roomPresence.get(roomId);
  if (!usersMap) return [];

  usersMap.delete(String(userId));
  if (usersMap.size === 0) {
    roomPresence.delete(roomId);
  }

  return getOnlineUsers(roomId);
}

/**
 * Clears all presence entries for a room (e.g., when a room is deleted).
 * @param {string} roomId
 */
export function clearRoom(roomId) {
  roomPresence.delete(roomId);
}

/**
 * Returns the list of currently online users in a room.
 * @param {string} roomId
 * @returns {Array<{ userId: string, name: string, avatar: string, color: string }>}
 */
export function getOnlineUsers(roomId) {
  const usersMap = roomPresence.get(roomId);
  if (!usersMap) return [];

  return Array.from(usersMap.values()).map((entry) => entry.user);
}

