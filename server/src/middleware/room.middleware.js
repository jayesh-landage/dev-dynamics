import { Room } from '../models/Room.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * Verifies the room exists and the authenticated user is a member.
 * Non-members receive 403 with join metadata so the client can render the join flow.
 */
export const requireRoomMember = asyncHandler(async (req, _res, next) => {
  const { roomId } = req.params;
  const room = await Room.findOne({ roomId }).select('+passwordHash');

  if (!room) {
    throw new ApiError(404, 'Room not found');
  }

  const member = room.members.find(
    (entry) => entry.userId.toString() === req.user._id.toString()
  );

  if (!member) {
    throw new ApiError(403, 'You must join this room to access it', null, {
      requiresJoin: true,
      requiresPassword: Boolean(room.passwordHash),
      roomName: room.name,
      language: room.language,
      isPrivate: room.isPrivate,
    });
  }

  req.room = room;
  req.roomRole = member.role;
  next();
});

/**
 * Enforces that the authenticated member holds one of the allowed roles in the room.
 * Must run after requireRoomMember (or resolves membership if req.room is not yet attached).
 * @param {...('owner'|'editor'|'viewer')} allowedRoles
 * @returns {import('express').RequestHandler}
 */
export function requireRoomRole(...allowedRoles) {
  return asyncHandler(async (req, _res, next) => {
    if (!req.room || !req.roomRole) {
      const { roomId } = req.params;
      const room = await Room.findOne({ roomId }).select('+passwordHash');
      if (!room) {
        throw new ApiError(404, 'Room not found');
      }
      const member = room.members.find(
        (entry) => entry.userId.toString() === req.user._id.toString()
      );
      if (!member) {
        throw new ApiError(403, 'You must join this room to access it', null, {
          requiresJoin: true,
          requiresPassword: Boolean(room.passwordHash),
          roomName: room.name,
          language: room.language,
          isPrivate: room.isPrivate,
        });
      }
      req.room = room;
      req.roomRole = member.role;
    }

    if (!allowedRoles.includes(req.roomRole)) {
      throw new ApiError(403, 'You do not have permission to perform this action');
    }

    next();
  });
}

