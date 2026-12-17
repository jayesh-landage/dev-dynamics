import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { File } from '../models/File.js';
import { Room } from '../models/Room.js';
import { User } from '../models/User.js';
import {
  socketReactSchema,
  socketSendChatSchema,
} from '../validators/message.validator.js';
import { socketAiAskSchema } from '../validators/ai.validator.js';
import {
  socketDebugHandoverSchema,
  socketDebugPositionSchema,
  socketDebugSessionActionSchema,
} from '../validators/debug.validator.js';
import * as aiService from './ai/ai.service.js';
import * as chatService from './chat.service.js';
import * as debugService from './debug/debug.service.js';
import * as presenceService from './presence.service.js';
import { verifyAccessToken } from './token.service.js';

let ioInstance = null;

const CHAT_RATE_LIMIT_MAX = 5;
const CHAT_RATE_LIMIT_WINDOW_MS = 5000;
const CHAT_TYPING_AUTO_CLEAR_MS = 4000;

// Map<userId, number[]> timestamps of recent chat messages
const chatSendTimestamps = new Map();
// Map<`${roomId}:${userId}`, NodeJS.Timeout>
const chatTypingTimers = new Map();

function checkChatRateLimit(userId) {
  const now = Date.now();
  const timestamps = (chatSendTimestamps.get(userId) || []).filter(
    (ts) => now - ts < CHAT_RATE_LIMIT_WINDOW_MS
  );
  if (timestamps.length >= CHAT_RATE_LIMIT_MAX) {
    chatSendTimestamps.set(userId, timestamps);
    return false;
  }
  timestamps.push(now);
  chatSendTimestamps.set(userId, timestamps);
  return true;
}

function clearChatTyping(io, roomId, userId, name) {
  const key = `${roomId}:${userId}`;
  const timer = chatTypingTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    chatTypingTimers.delete(key);
  }
  io.to(getRoomChannel(roomId)).emit('chat:typing', {
    roomId,
    userId,
    name,
    isTyping: false,
  });
}

/**
 * Formats the Socket.IO room channel name for a given roomId.
 * @param {string} roomId
 * @returns {string}
 */
export function getRoomChannel(roomId) {
  return `room:${roomId}`;
}

/**
 * Formats the Socket.IO personal channel name for a given userId.
 * @param {string} userId
 * @returns {string}
 */
export function getUserChannel(userId) {
  return `user:${userId}`;
}

/**
 * Returns the initialized Socket.IO server instance.
 * @returns {Server|null}
 */
export function getIO() {
  return ioInstance;
}

/**
 * Initializes Socket.IO on the HTTP server with JWT handshake authentication,
 * room presence, and realtime chat event handlers.
 * @param {import('node:http').Server} httpServer
 * @returns {Server}
 */
export function initSocketServer(httpServer) {
  const io = new Server(httpServer, {
    destroyUpgrade: false,
    cors: {
      origin: env.CLIENT_URL,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token || typeof token !== 'string') {
        return next(new Error('Authentication required'));
      }

      const payload = verifyAccessToken(token);
      const user = await User.findById(payload.sub);
      if (!user) {
        return next(new Error('User no longer exists'));
      }

      socket.user = {
        id: user._id.toString(),
        name: user.name,
        avatar: user.avatar || '',
        color: user.color,
      };

      return next();
    } catch {
      return next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    // Personal channel allows targeted control actions (e.g. force-leaving kicked user tabs)
    socket.join(`user:${socket.user.id}`);

    socket.on('room:join', async (payload = {}) => {
      try {
        const roomId = typeof payload.roomId === 'string' ? payload.roomId.trim() : '';
        if (!roomId) {
          socket.emit('room:error', { message: 'Room ID is required' });
          return;
        }

        const room = await Room.findOne({ roomId }).select('members');
        if (!room) {
          socket.emit('room:error', { roomId, message: 'Room not found' });
          return;
        }

        const isMember = room.members.some(
          (entry) => entry.userId.toString() === socket.user.id
        );
        if (!isMember) {
          socket.emit('room:error', { roomId, message: 'You are not a member of this room' });
          return;
        }

        const channel = getRoomChannel(roomId);
        await socket.join(channel);

        const onlineUsers = presenceService.addUser(roomId, socket.id, {
          userId: socket.user.id,
          name: socket.user.name,
          avatar: socket.user.avatar,
          color: socket.user.color,
        });

        socket.emit('room:joined', { roomId, onlineUsers });
        io.to(channel).emit('presence:update', { roomId, onlineUsers });
        debugService.handleControllerReconnect(roomId, socket.user.id);
      } catch {
        socket.emit('room:error', { message: 'Failed to join room presence' });
      }
    });

    socket.on('room:leave', async (payload = {}) => {
      const roomId = typeof payload.roomId === 'string' ? payload.roomId.trim() : '';
      if (!roomId) return;

      const channel = getRoomChannel(roomId);
      await socket.leave(channel);

      clearChatTyping(io, roomId, socket.user.id, socket.user.name);
      const { onlineUsers } = presenceService.removeSocket(roomId, socket.id);
      io.to(channel).emit('presence:update', { roomId, onlineUsers });
    });

    socket.on('run:start', async (payload = {}) => {
      try {
        const roomId = typeof payload.roomId === 'string' ? payload.roomId.trim() : '';
        const fileId = typeof payload.fileId === 'string' ? payload.fileId.trim() : '';
        const language = typeof payload.language === 'string' ? payload.language.trim() : 'javascript';
        if (!roomId || !fileId) return;

        const channel = getRoomChannel(roomId);
        if (!socket.rooms.has(channel)) return;

        const room = await Room.findOne({ roomId }).select('members').lean();
        const member = room?.members?.find((m) => m.userId.toString() === socket.user.id);
        if (!member || member.role === 'viewer') return;

        const file = await File.findOne({ _id: fileId, roomId, type: 'file' })
          .select('path')
          .lean();
        if (!file) return;

        io.to(channel).emit('run:started', {
          roomId,
          runId: null,
          user: {
            id: socket.user.id,
            name: socket.user.name,
            color: socket.user.color,
          },
          fileName: file.path,
          language,
          shared: Boolean(payload.shared ?? true),
        });
      } catch {
        // Non-fatal broadcast
      }
    });

    socket.on('chat:send', async (payload = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const tempId = payload?.tempId;

      try {
        const parsed = socketSendChatSchema.safeParse(payload);
        if (!parsed.success) {
          reply({
            ok: false,
            error: parsed.error.issues[0]?.message || 'Invalid message payload',
            tempId,
          });
          return;
        }

        const { roomId, text, type, language } = parsed.data;
        const channel = getRoomChannel(roomId);

        if (!socket.rooms.has(channel)) {
          reply({ ok: false, error: 'You are not connected to this room', tempId });
          return;
        }

        const isMember = await Room.exists({ roomId, 'members.userId': socket.user.id });
        if (!isMember) {
          reply({ ok: false, error: 'You are no longer a member of this room', tempId });
          return;
        }

        if (!checkChatRateLimit(socket.user.id)) {
          reply({
            ok: false,
            error: 'You are sending messages too fast. Please wait a few seconds.',
            tempId,
          });
          return;
        }

        const message = await chatService.createMessage(roomId, socket.user.id, {
          text,
          type,
          language,
        });

        clearChatTyping(io, roomId, socket.user.id, socket.user.name);
        io.to(channel).emit('chat:message', { roomId, message });
        reply({ ok: true, message, tempId });
      } catch (error) {
        reply({
          ok: false,
          error: error.message || 'Failed to send message',
          tempId,
        });
      }
    });

    socket.on('chat:typing', (payload = {}) => {
      const roomId = typeof payload.roomId === 'string' ? payload.roomId.trim() : '';
      if (!roomId) return;

      const channel = getRoomChannel(roomId);
      if (!socket.rooms.has(channel)) return;

      const isTyping = Boolean(payload.isTyping);
      const key = `${roomId}:${socket.user.id}`;
      const existingTimer = chatTypingTimers.get(key);
      if (existingTimer) {
        clearTimeout(existingTimer);
        chatTypingTimers.delete(key);
      }

      socket.to(channel).emit('chat:typing', {
        roomId,
        userId: socket.user.id,
        name: socket.user.name,
        isTyping,
      });

      if (isTyping) {
        const timer = setTimeout(() => {
          chatTypingTimers.delete(key);
          io.to(channel).emit('chat:typing', {
            roomId,
            userId: socket.user.id,
            name: socket.user.name,
            isTyping: false,
          });
        }, CHAT_TYPING_AUTO_CLEAR_MS);
        chatTypingTimers.set(key, timer);
      }
    });

    socket.on('chat:react', async (payload = {}) => {
      try {
        const parsed = socketReactSchema.safeParse(payload);
        if (!parsed.success) return;

        const { roomId, messageId, emoji } = parsed.data;
        const channel = getRoomChannel(roomId);
        if (!socket.rooms.has(channel)) return;

        const isMember = await Room.exists({ roomId, 'members.userId': socket.user.id });
        if (!isMember) return;

        const reactions = await chatService.toggleReaction(
          roomId,
          messageId,
          socket.user.id,
          emoji
        );

        io.to(channel).emit('chat:reaction', {
          roomId,
          messageId,
          reactions,
        });
      } catch {
        // Ignore invalid reaction attempts silently
      }
    });

    socket.on('ai:ask', async (payload = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const parsed = socketAiAskSchema.safeParse(payload);
        if (!parsed.success) {
          return reply({
            ok: false,
            message: parsed.error.issues[0]?.message || 'Invalid AI request',
          });
        }

        const { roomId } = parsed.data;
        const channel = getRoomChannel(roomId);
        if (!socket.rooms.has(channel)) {
          return reply({ ok: false, message: 'You are not joined to this room' });
        }

        const room = await Room.findOne({ roomId, 'members.userId': socket.user.id });
        if (!room) {
          return reply({ ok: false, message: 'You are not a member of this room' });
        }

        const result = await aiService.startAsk({
          room,
          user: { _id: socket.user.id, name: socket.user.name },
          ...parsed.data,
        });

        return reply({
          ok: true,
          conversationId: result.conversationId,
          messageId: result.messageId,
        });
      } catch (error) {
        return reply({
          ok: false,
          message: error?.message || 'Failed to start AI request',
        });
      }
    });

    socket.on('ai:stop', (payload = {}) => {
      const roomId = typeof payload.roomId === 'string' ? payload.roomId.trim() : '';
      const messageId = typeof payload.messageId === 'string' ? payload.messageId.trim() : '';
      if (!roomId) return;
      aiService.stopGeneration(roomId, socket.user.id, messageId);
    });

    let lastDebugPosAt = 0;

    socket.on('debug:position', async (payload = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const now = Date.now();
        if (now - lastDebugPosAt < 45) {
          return reply({ ok: true, throttled: true });
        }
        lastDebugPosAt = now;

        const parsed = socketDebugPositionSchema.safeParse(payload);
        if (!parsed.success) {
          return reply({ ok: false, message: 'Invalid debug position' });
        }
        const { roomId, sessionId, step } = parsed.data;
        const channel = getRoomChannel(roomId);
        if (!socket.rooms.has(channel)) {
          return reply({ ok: false, message: 'Not joined to room' });
        }
        const isMember = await Room.exists({ roomId, 'members.userId': socket.user.id });
        if (!isMember) {
          return reply({ ok: false, message: 'Not a room member' });
        }

        debugService.updatePosition(roomId, socket.user.id, sessionId, step);
        socket.to(channel).emit('debug:state', { sessionId, step });
        return reply({ ok: true });
      } catch (error) {
        return reply({ ok: false, message: error?.message || 'Failed to update position' });
      }
    });

    socket.on('debug:handover', async (payload = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const parsed = socketDebugHandoverSchema.safeParse(payload);
        if (!parsed.success) {
          return reply({ ok: false, message: 'Invalid handover payload' });
        }
        const { roomId, sessionId, toUserId } = parsed.data;
        const channel = getRoomChannel(roomId);
        if (!socket.rooms.has(channel)) {
          return reply({ ok: false, message: 'Not joined to room' });
        }
        const room = await Room.findOne({ roomId, 'members.userId': socket.user.id });
        if (!room) {
          return reply({ ok: false, message: 'Not a room member' });
        }
        const controller = debugService.handoverControl(room, socket.user.id, sessionId, toUserId);
        return reply({ ok: true, controller });
      } catch (error) {
        return reply({ ok: false, message: error?.message || 'Handover failed' });
      }
    });

    socket.on('debug:request-control', async (payload = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const parsed = socketDebugSessionActionSchema.safeParse(payload);
        if (!parsed.success) {
          return reply({ ok: false, message: 'Invalid request payload' });
        }
        const { roomId, sessionId } = parsed.data;
        const channel = getRoomChannel(roomId);
        if (!socket.rooms.has(channel)) {
          return reply({ ok: false, message: 'Not joined to room' });
        }
        const room = await Room.findOne({ roomId, 'members.userId': socket.user.id });
        const member = room?.members.find((m) => m.userId.toString() === socket.user.id);
        if (!member || member.role === 'viewer') {
          return reply({ ok: false, message: 'Only editors or owner can request control' });
        }
        const controllerId = debugService.getControllerId(roomId, sessionId);
        if (!controllerId) {
          return reply({ ok: false, message: 'No active debug session' });
        }
        io.to(getUserChannel(controllerId)).emit('debug:control-requested', {
          sessionId,
          userId: socket.user.id,
          name: socket.user.name,
        });
        return reply({ ok: true });
      } catch (error) {
        return reply({ ok: false, message: error?.message || 'Request failed' });
      }
    });

    socket.on('debug:take-control', async (payload = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const parsed = socketDebugSessionActionSchema.safeParse(payload);
        if (!parsed.success) {
          return reply({ ok: false, message: 'Invalid takeover payload' });
        }
        const { roomId, sessionId } = parsed.data;
        const channel = getRoomChannel(roomId);
        if (!socket.rooms.has(channel)) {
          return reply({ ok: false, message: 'Not joined to room' });
        }
        const room = await Room.findOne({ roomId, 'members.userId': socket.user.id });
        if (!room) {
          return reply({ ok: false, message: 'Not a room member' });
        }
        const controller = debugService.takeControl(room, socket.user, sessionId);
        return reply({ ok: true, controller });
      } catch (error) {
        return reply({ ok: false, message: error?.message || 'Takeover failed' });
      }
    });

    socket.on('disconnect', () => {
      const updates = presenceService.removeSocketFromAllRooms(socket.id);
      for (const { roomId, removedUserId, onlineUsers } of updates) {
        if (removedUserId) {
          clearChatTyping(io, roomId, removedUserId, socket.user.name);
          debugService.handleControllerDisconnect(roomId, removedUserId, async (rId) => {
            const rm = await Room.findOne({ roomId: rId }).select('ownerId').lean();
            if (!rm) return null;
            const ownerId = rm.ownerId.toString();
            return presenceService.getOnlineUsers(rId).find((u) => u.userId === ownerId) || null;
          });
        }
        io.to(getRoomChannel(roomId)).emit('presence:update', { roomId, onlineUsers });
      }
    });
  });

  ioInstance = io;
  return io;
}

/**
 * Forces all sockets belonging to a user to leave a room channel and updates presence.
 * @param {string} roomId
 * @param {string} userId
 */
export async function forceUserLeaveRoom(roomId, userId) {
  if (!ioInstance) return;
  const channel = getRoomChannel(roomId);
  ioInstance.in(`user:${userId}`).socketsLeave(channel);

  const onlineUsers = presenceService.removeUserFromRoom(roomId, userId);
  ioInstance.to(channel).emit('presence:update', { roomId, onlineUsers });
}

/**
 * Closes a room's Socket.IO channel and clears all presence tracking for it.
 * @param {string} roomId
 */
export function closeRoomChannel(roomId) {
  if (!ioInstance) return;
  const channel = getRoomChannel(roomId);
  ioInstance.socketsLeave(channel);
  presenceService.clearRoom(roomId);
}
