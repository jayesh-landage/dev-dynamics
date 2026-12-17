import bcrypt from 'bcrypt';
import { AIConversation } from '../models/AIConversation.js';
import { AIMessage } from '../models/AIMessage.js';
import { Message } from '../models/Message.js';
import { Room } from '../models/Room.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import * as roomService from './room.service.js';
import { hashToken } from './token.service.js';

const BCRYPT_ROUNDS = 12;

export async function addFavorite(userId, roomId) {
  const exists = await Room.exists({ roomId, 'members.userId': userId });
  if (!exists) {
    throw new ApiError(404, 'Room not found or not a member');
  }
  await User.updateOne({ _id: userId }, { $addToSet: { favoriteRoomIds: roomId } });
  return { roomId, isFavorite: true };
}

export async function removeFavorite(userId, roomId) {
  await User.updateOne({ _id: userId }, { $pull: { favoriteRoomIds: roomId } });
  return { roomId, isFavorite: false };
}

export async function updateProfile(userId, updates) {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'User not found');

  if (updates.name !== undefined) user.name = updates.name;
  if (updates.color !== undefined) user.color = updates.color;
  await user.save();

  return user.toJSON();
}

export async function changePassword(userId, { currentPassword, newPassword }, currentRefreshToken) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) throw new ApiError(404, 'User not found');

  const ok = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!ok) {
    throw new ApiError(401, 'Current password is incorrect');
  }

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

  // Revoke all refresh tokens except the current session's token
  const currentHash = currentRefreshToken ? hashToken(currentRefreshToken) : null;
  user.refreshTokens = currentHash
    ? user.refreshTokens.filter((t) => t === currentHash)
    : [];

  await user.save();
  return { revokedOthers: true };
}

export async function logoutOtherSessions(userId, currentRefreshToken) {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'User not found');

  const currentHash = currentRefreshToken ? hashToken(currentRefreshToken) : null;
  const before = user.refreshTokens.length;
  user.refreshTokens = currentHash
    ? user.refreshTokens.filter((t) => t === currentHash)
    : [];
  await user.save();

  return { revokedCount: Math.max(0, before - user.refreshTokens.length) };
}

export async function deleteAccount(userId, confirmEmail) {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'User not found');

  if (user.email.toLowerCase() !== confirmEmail.trim().toLowerCase()) {
    throw new ApiError(400, 'Email confirmation does not match your account email');
  }

  // Delete all rooms owned by this user (reuses room deletion cleanup for Mongo + Yjs)
  const ownedRooms = await Room.find({ ownerId: user._id });
  for (const room of ownedRooms) {
    await roomService.deleteRoom(room);
  }

  // Remove user from any other rooms they joined
  const joinedRooms = await Room.find({ 'members.userId': user._id });
  for (const room of joinedRooms) {
    await roomService.leaveRoom(room, user._id.toString()).catch(() => {});
  }

  // Delete AI conversations & messages
  await Promise.all([
    AIConversation.deleteMany({ userId: user._id }),
    AIMessage.deleteMany({ userId: user._id }),
    // Keep chat messages in rooms, anonymizing sender to "Deleted user"
    Message.updateMany({ userId: user._id }, { $set: { userId: null } }),
  ]);

  await User.deleteOne({ _id: user._id });
}
