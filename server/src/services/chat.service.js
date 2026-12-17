import mongoose from 'mongoose';
import { Message } from '../models/Message.js';
import { ApiError } from '../utils/ApiError.js';
import { ALLOWED_REACTIONS, sanitizeMessageText } from '../validators/message.validator.js';
import { getIO, getRoomChannel } from './socketServer.js';

const SENDER_PUBLIC_FIELDS = '_id name avatar color';

/**
 * Formats a Message Mongoose document into the public API / Socket.IO payload.
 * Masks message text when soft-deleted.
 * @param {import('mongoose').Document|object} msgDoc
 * @returns {object}
 */
export function formatMessage(msgDoc) {
  const userObj =
    msgDoc.userId && typeof msgDoc.userId === 'object' && msgDoc.userId._id
      ? {
          _id: msgDoc.userId._id.toString(),
          name: msgDoc.userId.name,
          avatar: msgDoc.userId.avatar || '',
          color: msgDoc.userId.color,
        }
      : null;

  const isDeleted = Boolean(msgDoc.deletedAt);

  return {
    _id: msgDoc._id.toString(),
    roomId: msgDoc.roomId,
    type: msgDoc.type,
    sender: userObj,
    text: isDeleted ? 'This message was deleted' : msgDoc.text,
    language: isDeleted ? undefined : msgDoc.language,
    reactions: isDeleted
      ? []
      : (msgDoc.reactions || []).map((r) => ({
          emoji: r.emoji,
          userIds: (r.userIds || []).map((id) => id.toString()),
        })),
    editedAt: msgDoc.editedAt || null,
    deletedAt: msgDoc.deletedAt || null,
    createdAt: msgDoc.createdAt,
    updatedAt: msgDoc.updatedAt,
  };
}

/**
 * Lists room messages using cursor-based pagination (newest first).
 * @param {string} roomId
 * @param {{ before?: string, limit?: number }} [options]
 * @returns {Promise<{ messages: Array<object>, hasMore: boolean }>}
 */
export async function listMessages(roomId, { before, limit = 30 } = {}) {
  const query = { roomId };

  if (before) {
    if (mongoose.Types.ObjectId.isValid(before)) {
      const refMsg = await Message.findOne({ _id: before, roomId })
        .select('createdAt')
        .lean();
      if (refMsg) {
        query.$or = [
          { createdAt: { $lt: refMsg.createdAt } },
          { createdAt: refMsg.createdAt, _id: { $lt: new mongoose.Types.ObjectId(before) } },
        ];
      } else {
        query._id = { $lt: new mongoose.Types.ObjectId(before) };
      }
    } else {
      const parsedDate = new Date(before);
      if (!Number.isNaN(parsedDate.getTime())) {
        query.createdAt = { $lt: parsedDate };
      }
    }
  }

  const docs = await Message.find(query)
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .populate('userId', SENDER_PUBLIC_FIELDS)
    .lean();

  const hasMore = docs.length > limit;
  const page = hasMore ? docs.slice(0, limit) : docs;

  return {
    messages: page.map(formatMessage),
    hasMore,
  };
}

/**
 * Creates a user chat message (text or code) and returns the formatted message.
 * @param {string} roomId
 * @param {string} userId
 * @param {{ text: string, type?: 'text'|'code', language?: string }} input
 * @returns {Promise<object>}
 */
export async function createMessage(roomId, userId, { text, type = 'text', language }) {
  const cleanText = sanitizeMessageText(text);
  if (!cleanText) {
    throw new ApiError(400, 'Message cannot be empty');
  }
  if (cleanText.length > 4000) {
    throw new ApiError(400, 'Message must be at most 4000 characters');
  }

  const created = await Message.create({
    roomId,
    userId,
    type,
    text: cleanText,
    language: type === 'code' ? language || 'plaintext' : undefined,
  });

  await created.populate('userId', SENDER_PUBLIC_FIELDS);
  return formatMessage(created);
}

/**
 * Creates a persisted system message and broadcasts it to the room.
 * @param {string} roomId
 * @param {string} text
 * @returns {Promise<object>}
 */
export async function createSystemMessage(roomId, text) {
  const created = await Message.create({
    roomId,
    userId: null,
    type: 'system',
    text: sanitizeMessageText(text),
  });

  const formatted = formatMessage(created);
  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('chat:message', {
      roomId,
      message: formatted,
    });
  }
  return formatted;
}

/**
 * Edits an existing non-deleted message (author only) and broadcasts chat:edited.
 * @param {string} roomId
 * @param {string} messageId
 * @param {string} userId
 * @param {string} rawText
 * @returns {Promise<object>}
 */
export async function editMessage(roomId, messageId, userId, rawText) {
  if (!mongoose.Types.ObjectId.isValid(messageId)) {
    throw new ApiError(400, 'Invalid message ID');
  }

  const msg = await Message.findOne({ _id: messageId, roomId });
  if (!msg) {
    throw new ApiError(404, 'Message not found');
  }
  if (msg.type === 'system' || !msg.userId) {
    throw new ApiError(400, 'System messages cannot be edited');
  }
  if (msg.userId.toString() !== String(userId)) {
    throw new ApiError(403, 'You can only edit your own messages');
  }
  if (msg.deletedAt) {
    throw new ApiError(400, 'Deleted messages cannot be edited');
  }

  const cleanText = sanitizeMessageText(rawText);
  if (!cleanText || cleanText.length > 4000) {
    throw new ApiError(400, 'Message must be between 1 and 4000 characters');
  }

  msg.text = cleanText;
  msg.editedAt = new Date();
  await msg.save();
  await msg.populate('userId', SENDER_PUBLIC_FIELDS);

  const formatted = formatMessage(msg);
  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('chat:edited', {
      roomId,
      message: formatted,
    });
  }

  return formatted;
}

/**
 * Soft-deletes a message (author or room owner) and broadcasts chat:deleted.
 * @param {string} roomId
 * @param {string} messageId
 * @param {string} userId
 * @param {string} roomRole
 * @returns {Promise<{ messageId: string, deletedAt: Date }>}
 */
export async function deleteMessage(roomId, messageId, userId, roomRole) {
  if (!mongoose.Types.ObjectId.isValid(messageId)) {
    throw new ApiError(400, 'Invalid message ID');
  }

  const msg = await Message.findOne({ _id: messageId, roomId });
  if (!msg) {
    throw new ApiError(404, 'Message not found');
  }
  if (msg.type === 'system') {
    throw new ApiError(400, 'System messages cannot be deleted');
  }

  const isAuthor = msg.userId && msg.userId.toString() === String(userId);
  const isOwner = roomRole === 'owner';
  if (!isAuthor && !isOwner) {
    throw new ApiError(403, 'You do not have permission to delete this message');
  }

  if (!msg.deletedAt) {
    msg.deletedAt = new Date();
    msg.reactions = [];
    await msg.save();
  }

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('chat:deleted', {
      roomId,
      messageId: msg._id.toString(),
    });
  }

  return {
    messageId: msg._id.toString(),
    deletedAt: msg.deletedAt,
  };
}

/**
 * Toggles an emoji reaction for a user on a non-deleted message.
 * @param {string} roomId
 * @param {string} messageId
 * @param {string} userId
 * @param {string} emoji
 * @returns {Promise<Array<{ emoji: string, userIds: string[] }>>}
 */
export async function toggleReaction(roomId, messageId, userId, emoji) {
  if (!mongoose.Types.ObjectId.isValid(messageId)) {
    throw new ApiError(400, 'Invalid message ID');
  }
  if (!ALLOWED_REACTIONS.includes(emoji)) {
    throw new ApiError(400, 'Unsupported reaction emoji');
  }

  const msg = await Message.findOne({ _id: messageId, roomId });
  if (!msg) {
    throw new ApiError(404, 'Message not found');
  }
  if (msg.deletedAt) {
    throw new ApiError(400, 'Cannot react to a deleted message');
  }

  const userIdStr = String(userId);
  const existingIndex = msg.reactions.findIndex((r) => r.emoji === emoji);

  if (existingIndex === -1) {
    msg.reactions.push({ emoji, userIds: [userId] });
  } else {
    const entry = msg.reactions[existingIndex];
    const hasReacted = entry.userIds.some((id) => id.toString() === userIdStr);
    if (hasReacted) {
      entry.userIds = entry.userIds.filter((id) => id.toString() !== userIdStr);
      if (entry.userIds.length === 0) {
        msg.reactions.splice(existingIndex, 1);
      }
    } else {
      entry.userIds.push(userId);
    }
  }

  await msg.save();

  return msg.reactions.map((r) => ({
    emoji: r.emoji,
    userIds: r.userIds.map((id) => id.toString()),
  }));
}

/**
 * Deletes all messages belonging to a deleted room.
 * @param {string} roomId
 * @returns {Promise<void>}
 */
export async function deleteRoomMessages(roomId) {
  await Message.deleteMany({ roomId });
}

