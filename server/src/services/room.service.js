import bcrypt from 'bcryptjs';
import { File } from '../models/File.js';
import { Room } from '../models/Room.js';
import { ROOM_TEMPLATES } from '../templates/roomTemplates.js';
import { ApiError } from '../utils/ApiError.js';
import * as activityService from './activity.service.js';
import * as aiService from './ai/ai.service.js';
import * as chatService from './chat.service.js';
import * as debugService from './debug/debug.service.js';
import * as fileService from './file.service.js';
import * as presenceService from './presence.service.js';
import * as ragIndexer from './rag/indexer.js';
import * as runService from './run.service.js';
import * as snapshotService from './snapshot.service.js';
import {
  closeRoomChannel,
  forceUserLeaveRoom,
  getIO,
  getRoomChannel,
} from './socketServer.js';
import * as docManager from './yjs/docManager.js';

const ROOM_PASSWORD_ROUNDS = 10;
const USER_PUBLIC_FIELDS = '_id name avatar color';

/**
 * Escapes special regular expression characters in user-supplied search strings.
 * @param {string} value
 * @returns {string}
 */
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Formats a populated Room Mongoose document into a safe, consistent API payload.
 * Never includes passwordHash; computes hasPassword instead.
 * @param {import('mongoose').Document} roomDoc
 * @param {string} currentUserId
 * @returns {object}
 */
function formatRoom(roomDoc, currentUserId) {
  const currentIdStr = String(currentUserId);
  const ownerPopulated = roomDoc.ownerId && typeof roomDoc.ownerId === 'object' && roomDoc.ownerId._id
    ? {
        _id: roomDoc.ownerId._id.toString(),
        name: roomDoc.ownerId.name,
        avatar: roomDoc.ownerId.avatar || '',
        color: roomDoc.ownerId.color,
      }
    : { _id: String(roomDoc.ownerId) };

  const members = (roomDoc.members || []).map((entry) => {
    const userObj = entry.userId && typeof entry.userId === 'object' && entry.userId._id
      ? entry.userId
      : null;
    const idStr = userObj ? userObj._id.toString() : String(entry.userId);

    return {
      _id: idStr,
      userId: idStr,
      name: userObj?.name || '',
      avatar: userObj?.avatar || '',
      color: userObj?.color || '#6366f1',
      role: entry.role,
      joinedAt: entry.joinedAt,
    };
  });

  const currentMember = members.find((m) => m.userId === currentIdStr);

  return {
    _id: roomDoc._id.toString(),
    roomId: roomDoc.roomId,
    name: roomDoc.name,
    description: roomDoc.description || '',
    language: roomDoc.language,
    isPrivate: Boolean(roomDoc.isPrivate),
    hasPassword: Boolean(roomDoc.passwordHash),
    ownerId: ownerPopulated._id,
    owner: ownerPopulated,
    members,
    memberCount: members.length,
    myRole: currentMember?.role || null,
    createdAt: roomDoc.createdAt,
    updatedAt: roomDoc.updatedAt,
  };
}

/**
 * Creates a new collaborative room with the creator assigned as the sole owner.
 * @param {string} userId - Authenticated creator ID
 * @param {{ name: string, description?: string, language?: string, isPrivate?: boolean, password?: string }} data
 * @returns {Promise<object>} Formatted room object
 */
export async function createRoom(
  userId,
  { name, description, language, isPrivate, password, template = 'blank' }
) {
  const passwordHash =
    password && password.length > 0
      ? await bcrypt.hash(password, ROOM_PASSWORD_ROUNDS)
      : undefined;

  const tpl = ROOM_TEMPLATES[template];
  const resolvedLanguage = tpl?.language || language || 'javascript';

  const room = await Room.create({
    name,
    description: description || '',
    ownerId: userId,
    language: resolvedLanguage,
    isPrivate: Boolean(isPrivate),
    passwordHash,
    members: [
      {
        userId,
        role: 'owner',
        joinedAt: new Date(),
      },
    ],
  });

  await room.populate([
    { path: 'ownerId', select: USER_PUBLIC_FIELDS },
    { path: 'members.userId', select: USER_PUBLIC_FIELDS },
  ]);

  if (tpl?.items?.length) {
    const folderIds = new Map();
    const sorted = [...tpl.items].sort(
      (a, b) => a.path.split('/').length - b.path.split('/').length
    );
    for (const item of sorted) {
      const parentPath = item.path.includes('/')
        ? item.path.slice(0, item.path.lastIndexOf('/'))
        : null;
      const parentId = parentPath ? folderIds.get(parentPath) || null : null;
      const created = await File.create({
        roomId: room.roomId,
        type: item.type,
        parentId,
        name: item.name,
        path: item.path,
        language: item.language || 'plaintext',
        content: item.content || '',
      });
      if (item.type === 'folder') folderIds.set(item.path, created._id);
    }
  } else {
    await fileService.createDefaultFile(room.roomId, room.language);
  }

  return formatRoom(room, userId);
}

/**
 * Lists rooms where the user is a member with filtering, sorting, pagination, favorites, and online counts.
 */
export async function listRooms(user, { search, filter = 'all', sort = 'recent', page = 1, limit = 24 } = {}) {
  const userId = user._id || user;
  const userIdStr = userId.toString();
  const favSet = new Set(user.favoriteRoomIds || []);

  const query = { 'members.userId': userId };
  if (search && search.trim()) {
    query.name = { $regex: escapeRegex(search.trim()), $options: 'i' };
  }
  if (filter === 'owned') {
    query.ownerId = userId;
  } else if (filter === 'shared') {
    query.ownerId = { $ne: userId };
  } else if (filter === 'favorites') {
    query.roomId = { $in: [...favSet] };
  }

  const sortSpec =
    sort === 'name' ? { name: 1 } : sort === 'created' ? { createdAt: -1 } : { updatedAt: -1 };

  const skip = (page - 1) * limit;
  const rooms = await Room.find(query)
    .select('+passwordHash')
    .sort(sortSpec)
    .skip(skip)
    .limit(limit + 1)
    .populate([
      { path: 'ownerId', select: USER_PUBLIC_FIELDS },
      { path: 'members.userId', select: USER_PUBLIC_FIELDS },
    ]);

  const hasMore = rooms.length > limit;
  const sliced = hasMore ? rooms.slice(0, limit) : rooms;

  return {
    rooms: sliced.map((room) => {
      const formatted = formatRoom(room, userIdStr);
      return {
        ...formatted,
        isFavorite: favSet.has(room.roomId),
        onlineCount: presenceService.getOnlineUsers(room.roomId).length,
      };
    }),
    hasMore,
    page,
  };
}

/**
 * Duplicates a room's files and settings into a new room owned by the requester.
 */
export async function duplicateRoom(sourceRoom, user) {
  const userId = user._id.toString();
  await docManager.flushRoomIfLoaded(sourceRoom.roomId);

  const newRoom = await Room.create({
    name: `${sourceRoom.name} (Copy)`.slice(0, 60),
    description: sourceRoom.description || '',
    ownerId: userId,
    language: sourceRoom.language || 'javascript',
    isPrivate: Boolean(sourceRoom.isPrivate),
    members: [{ userId, role: 'owner', joinedAt: new Date() }],
  });

  const sourceFiles = await File.find({ roomId: sourceRoom.roomId }).lean();
  const sorted = [...sourceFiles].sort(
    (a, b) => a.path.split('/').length - b.path.split('/').length
  );
  const idMap = new Map();
  for (const item of sorted) {
    const newParentId = item.parentId ? idMap.get(item.parentId.toString()) || null : null;
    const created = await File.create({
      roomId: newRoom.roomId,
      type: item.type,
      parentId: newParentId,
      name: item.name,
      path: item.path,
      language: item.language,
      content: item.type === 'file' ? item.content || '' : '',
    });
    idMap.set(item._id.toString(), created._id);
  }

  await newRoom.populate([
    { path: 'ownerId', select: USER_PUBLIC_FIELDS },
    { path: 'members.userId', select: USER_PUBLIC_FIELDS },
  ]);

  return formatRoom(newRoom, userId);
}

/**
 * Retrieves full room details for an existing member.
 * @param {import('mongoose').Document} roomDoc - Room document attached by requireRoomMember
 * @param {string} userId - Authenticated user ID
 * @returns {Promise<object>}
 */
export async function getRoomDetails(roomDoc, userId) {
  await roomDoc.populate([
    { path: 'ownerId', select: USER_PUBLIC_FIELDS },
    { path: 'members.userId', select: USER_PUBLIC_FIELDS },
  ]);

  return formatRoom(roomDoc, userId);
}

/**
 * Joins a room by its shareable roomId. Verifies password if protected.
 * Joining a room you are already a member of is idempotent.
 * @param {string} roomId - Shareable 8-char room code
 * @param {import('mongoose').Document} user - Authenticated user document
 * @param {string} [password] - Optional room password
 * @returns {Promise<object>}
 */
export async function joinRoom(roomId, user, password) {
  const room = await Room.findOne({ roomId }).select('+passwordHash');
  if (!room) {
    throw new ApiError(404, 'Room not found');
  }

  const userIdStr = user._id.toString();
  const alreadyMember = room.members.some((m) => m.userId.toString() === userIdStr);

  if (alreadyMember) {
    await room.populate([
      { path: 'ownerId', select: USER_PUBLIC_FIELDS },
      { path: 'members.userId', select: USER_PUBLIC_FIELDS },
    ]);
    return formatRoom(room, userIdStr);
  }

  if (room.passwordHash) {
    if (!password || !(await bcrypt.compare(password, room.passwordHash))) {
      throw new ApiError(403, 'Incorrect room password');
    }
  }

  const joinedAt = new Date();
  room.members.push({
    userId: user._id,
    role: 'editor',
    joinedAt,
  });
  await room.save();

  await room.populate([
    { path: 'ownerId', select: USER_PUBLIC_FIELDS },
    { path: 'members.userId', select: USER_PUBLIC_FIELDS },
  ]);

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('member:joined', {
      roomId,
      user: {
        _id: userIdStr,
        userId: userIdStr,
        name: user.name,
        avatar: user.avatar || '',
        color: user.color,
        role: 'editor',
        joinedAt,
      },
    });
  }

  await chatService.createSystemMessage(roomId, `${user.name} joined the room`);
  await activityService.logActivity(roomId, userIdStr, 'member.joined', { name: user.name });

  return formatRoom(room, userIdStr);
}

/**
 * Removes the current user from a room. Owners cannot leave and must delete the room.
 * @param {import('mongoose').Document} room - Room document attached by requireRoomMember
 * @param {string} userId - Authenticated user ID
 * @returns {Promise<void>}
 */
export async function leaveRoom(room, userId) {
  const userIdStr = String(userId);
  if (room.ownerId.toString() === userIdStr) {
    throw new ApiError(400, 'Room owner cannot leave the room. Delete the room instead.');
  }

  room.members = room.members.filter((m) => m.userId.toString() !== userIdStr);
  await room.save();

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(room.roomId)).emit('member:left', {
      roomId: room.roomId,
      userId: userIdStr,
    });
  }
  await forceUserLeaveRoom(room.roomId, userIdStr);
  docManager.closeUserConnections(room.roomId, userIdStr);
  await aiService.deleteUserRoomAI(room.roomId, userIdStr);
  debugService.handleUserRemovedOrDemoted(room, userIdStr, 'controller-left');
  await activityService.logActivity(room.roomId, userIdStr, 'member.left', {});
}

/**
 * Updates room settings (owner only). Passing an empty string for password removes password protection.
 * @param {import('mongoose').Document} room - Room document
 * @param {string} userId - Owner user ID
 * @param {{ name?: string, description?: string, language?: string, isPrivate?: boolean, password?: string }} updates
 * @returns {Promise<object>}
 */
export async function updateRoom(room, userId, updates) {
  if (updates.name !== undefined) room.name = updates.name;
  if (updates.description !== undefined) room.description = updates.description;
  if (updates.language !== undefined) room.language = updates.language;
  if (updates.isPrivate !== undefined) room.isPrivate = updates.isPrivate;

  if (updates.password !== undefined) {
    if (updates.password === '') {
      room.passwordHash = undefined;
    } else {
      room.passwordHash = await bcrypt.hash(updates.password, ROOM_PASSWORD_ROUNDS);
    }
  }

  await room.save();

  await room.populate([
    { path: 'ownerId', select: USER_PUBLIC_FIELDS },
    { path: 'members.userId', select: USER_PUBLIC_FIELDS },
  ]);

  const formatted = formatRoom(room, userId);

  const io = getIO();
  if (io) {
    const sharedRoom = { ...formatted };
    delete sharedRoom.myRole;
    io.to(getRoomChannel(room.roomId)).emit('room:updated', {
      roomId: room.roomId,
      room: sharedRoom,
    });
  }

  await activityService.logActivity(room.roomId, userId, 'room.updated', {
    name: room.name,
    language: room.language,
  });

  return formatted;
}

/**
 * Changes a member's role to "editor" or "viewer" (owner only).
 * @param {import('mongoose').Document} room - Room document
 * @param {string} ownerId - Authenticated owner ID
 * @param {string} targetUserId - Target member ID
 * @param {'editor'|'viewer'} role - New role
 * @returns {Promise<object>}
 */
export async function changeMemberRole(room, ownerId, targetUserId, role) {
  const targetIdStr = String(targetUserId);
  if (room.ownerId.toString() === targetIdStr) {
    throw new ApiError(400, 'Cannot change the owner role');
  }

  const member = room.members.find((m) => m.userId.toString() === targetIdStr);
  if (!member) {
    throw new ApiError(404, 'Member not found in this room');
  }

  member.role = role;
  await room.save();

  docManager.updateConnectionRole(room.roomId, targetIdStr, role);
  if (role === 'viewer') {
    debugService.handleUserRemovedOrDemoted(room, targetIdStr, 'kicked');
  }

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(room.roomId)).emit('member:role-changed', {
      roomId: room.roomId,
      userId: targetIdStr,
      role,
    });
  }

  await room.populate([
    { path: 'ownerId', select: USER_PUBLIC_FIELDS },
    { path: 'members.userId', select: USER_PUBLIC_FIELDS },
  ]);

  const formatted = formatRoom(room, ownerId);
  const ownerName = formatted.owner?.name || 'Owner';
  const targetMember = formatted.members.find((m) => m.userId === targetIdStr);
  if (targetMember) {
    await chatService.createSystemMessage(
      room.roomId,
      `${ownerName} changed ${targetMember.name}'s role to ${role}`
    );
    await activityService.logActivity(room.roomId, ownerId, 'member.role_changed', {
      targetUserId: targetIdStr,
      targetName: targetMember.name,
      role,
    });
  }

  return formatted;
}

/**
 * Removes (kicks) a member from the room and disconnects their sockets from the room channel.
 * @param {import('mongoose').Document} room - Room document
 * @param {string} ownerId - Authenticated owner ID
 * @param {string} targetUserId - Member user ID to kick
 * @returns {Promise<object>}
 */
export async function kickMember(room, ownerId, targetUserId) {
  const targetIdStr = String(targetUserId);
  const ownerIdStr = String(ownerId);

  if (targetIdStr === ownerIdStr || targetIdStr === room.ownerId.toString()) {
    throw new ApiError(400, 'Cannot kick the room owner or yourself');
  }

  const exists = room.members.some((m) => m.userId.toString() === targetIdStr);
  if (!exists) {
    throw new ApiError(404, 'Member not found in this room');
  }

  await room.populate([
    { path: 'ownerId', select: USER_PUBLIC_FIELDS },
    { path: 'members.userId', select: USER_PUBLIC_FIELDS },
  ]);
  const ownerName = room.ownerId?.name || 'Owner';
  const kickedEntry = room.members.find((m) => m.userId?._id?.toString() === targetIdStr);
  const kickedName = kickedEntry?.userId?.name || 'A member';

  room.members = room.members.filter(
    (m) => (m.userId?._id ? m.userId._id.toString() : m.userId.toString()) !== targetIdStr
  );
  await room.save();

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(room.roomId))
      .to(`user:${targetIdStr}`)
      .emit('member:kicked', {
        roomId: room.roomId,
        userId: targetIdStr,
      });
  }
  await forceUserLeaveRoom(room.roomId, targetIdStr);
  docManager.closeUserConnections(room.roomId, targetIdStr);
  await aiService.deleteUserRoomAI(room.roomId, targetIdStr);
  debugService.handleUserRemovedOrDemoted(room, targetIdStr, 'kicked');

  await chatService.createSystemMessage(
    room.roomId,
    `${ownerName} removed ${kickedName} from the room`
  );
  await activityService.logActivity(room.roomId, ownerId, 'member.kicked', {
    targetUserId: targetIdStr,
    targetName: kickedName,
  });

  return formatRoom(room, ownerId);
}

/**
 * Permanently deletes a room and notifies all connected participants (owner only).
 * @param {import('mongoose').Document} room - Room document
 * @returns {Promise<void>}
 */
export async function deleteRoom(room) {
  const { roomId } = room;
  docManager.closeRoomConnections(roomId);

  await Promise.all([
    Room.deleteOne({ _id: room._id }),
    fileService.deleteRoomFiles(roomId),
    chatService.deleteRoomMessages(roomId),
    runService.deleteRoomRuns(roomId),
    ragIndexer.handleRoomDeleted(roomId),
    aiService.deleteRoomAI(roomId),
    snapshotService.deleteRoomSnapshots(roomId),
    activityService.deleteRoomActivities(roomId),
  ]);
  debugService.handleRoomDeleted(roomId);

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('room:deleted', { roomId });
  }
  closeRoomChannel(roomId);
}
