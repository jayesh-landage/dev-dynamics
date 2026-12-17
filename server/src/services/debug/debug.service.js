import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import * as activityService from '../activity.service.js';
import * as chatService from '../chat.service.js';
import * as presenceService from '../presence.service.js';
import { getIO, getRoomChannel } from '../socketServer.js';
import { validateTrace } from './validateTrace.js';

const MAX_INFLATED_BYTES = 10 * 1024 * 1024;

/**
 * In-memory active debug sessions: Map<roomId, DebugSession>.
 * Sessions are intentionally ephemeral and end on server restart;
 * clients clear their local debug state when GET /session returns 404.
 */
const activeSessions = new Map();

function resetTtlTimer(session) {
  if (session.ttlTimer) clearTimeout(session.ttlTimer);
  session.ttlTimer = setTimeout(() => {
    endSessionInternal(session.roomId, 'expired');
  }, env.DEBUG_SESSION_TTL_MS);
}

function clearTimers(session) {
  if (session.ttlTimer) {
    clearTimeout(session.ttlTimer);
    session.ttlTimer = null;
  }
  if (session.graceTimer) {
    clearTimeout(session.graceTimer);
    session.graceTimer = null;
  }
}

export function formatSession(session) {
  return {
    sessionId: session.sessionId,
    roomId: session.roomId,
    controllerUserId: session.controllerUserId,
    startedBy: session.startedBy,
    meta: session.meta,
    step: session.step,
    createdAt: session.createdAt,
    lastActivityAt: session.lastActivityAt,
  };
}

function endSessionInternal(roomId, reason = 'stopped') {
  const session = activeSessions.get(roomId);
  if (!session) return null;
  clearTimers(session);
  activeSessions.delete(roomId);

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('debug:ended', {
      sessionId: session.sessionId,
      reason,
    });
  }
  activityService.logActivity(roomId, session.controllerUserId, 'debug.ended', {
    reason,
    entryPath: session.meta?.entryPath,
  });
  return session;
}

/**
 * Validates and starts (or replaces) a debug session from a raw gzipped trace payload.
 * @param {import('mongoose').Document} room
 * @param {import('mongoose').Document} user
 * @param {Buffer} rawGzBuffer
 * @returns {Promise<object>}
 */
export async function createSession(room, user, rawGzBuffer) {
  const roomId = room.roomId;
  const userId = user._id.toString();

  if (!Buffer.isBuffer(rawGzBuffer) || rawGzBuffer.length === 0) {
    throw new ApiError(422, 'Empty trace payload');
  }
  if (rawGzBuffer.length > env.DEBUG_MAX_TRACE_BYTES_GZ) {
    throw new ApiError(413, 'Compressed debug trace exceeds maximum allowed size');
  }

  let inflated;
  try {
    inflated = zlib.gunzipSync(rawGzBuffer, { maxOutputLength: MAX_INFLATED_BYTES });
  } catch (err) {
    if (err?.code === 'ERR_BUFFER_TOO_LARGE') {
      throw new ApiError(413, 'Inflated debug trace exceeds 10 MB limit');
    }
    throw new ApiError(422, 'Trace payload must be valid gzip-compressed JSON');
  }

  let parsed;
  try {
    parsed = JSON.parse(inflated.toString('utf8'));
  } catch {
    throw new ApiError(422, 'Trace payload is not valid JSON');
  }

  const trace = validateTrace(parsed, env.DEBUG_MAX_STEPS);

  const existing = activeSessions.get(roomId);
  const isOwner = room.ownerId.toString() === userId;
  let wasReplaced = false;

  if (existing) {
    if (existing.controllerUserId !== userId && !isOwner) {
      throw new ApiError(409, `${existing.startedBy.name} is already debugging`);
    }
    endSessionInternal(roomId, 'replaced');
    wasReplaced = true;
  }

  const entryFile =
    trace.files.find((f) => f.fileId === trace.entryFileId) || trace.files[0];

  const now = new Date().toISOString();
  const session = {
    sessionId: crypto.randomUUID(),
    roomId,
    controllerUserId: userId,
    startedBy: {
      id: userId,
      name: user.name,
      avatar: user.avatar || '',
      color: user.color,
    },
    traceGz: rawGzBuffer,
    meta: {
      language: trace.language,
      entryPath: entryFile.path,
      stepCount: trace.steps.length,
      status: trace.status,
      truncated: trace.truncated,
      files: trace.files,
    },
    step: 0,
    createdAt: now,
    lastActivityAt: now,
    ttlTimer: null,
    graceTimer: null,
  };

  resetTtlTimer(session);
  activeSessions.set(roomId, session);

  const formatted = formatSession(session);
  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('debug:started', {
      session: formatted,
    });
  }

  if (!wasReplaced) {
    await chatService.createSystemMessage(
      roomId,
      `${user.name} started debugging ${entryFile.path}`
    );
    await activityService.logActivity(roomId, userId, 'debug.started', {
      entryPath: entryFile.path,
      language: trace.language,
    });
  }

  return formatted;
}

/**
 * Returns the active session metadata for a room, or throws 404.
 */
export function getSession(roomId) {
  const session = activeSessions.get(roomId);
  if (!session) {
    throw new ApiError(404, 'No active debug session');
  }
  return formatSession(session);
}

/**
 * Returns the stored gzipped trace buffer for a session, or throws 404.
 */
export function getSessionTraceGz(roomId, sessionId) {
  const session = activeSessions.get(roomId);
  if (!session || session.sessionId !== sessionId) {
    throw new ApiError(404, 'Debug session not found');
  }
  return session.traceGz;
}

/**
 * Stops an active debug session (controller or room owner only).
 */
export function stopSession(room, user) {
  const roomId = room.roomId;
  const userId = user._id.toString();
  const session = activeSessions.get(roomId);
  if (!session) {
    throw new ApiError(404, 'No active debug session');
  }

  const isOwner = room.ownerId.toString() === userId;
  if (session.controllerUserId !== userId && !isOwner) {
    throw new ApiError(403, 'Only the debug controller or room owner can stop debugging');
  }

  endSessionInternal(roomId, 'stopped');
}

/**
 * Updates the controller's current replay step.
 */
export function updatePosition(roomId, userId, sessionId, step) {
  const session = activeSessions.get(roomId);
  if (!session || session.sessionId !== sessionId) {
    throw new ApiError(404, 'Debug session not found');
  }
  if (session.controllerUserId !== userId) {
    throw new ApiError(403, 'Only the controller can step this debug session');
  }

  const maxStep = Math.max(0, session.meta.stepCount - 1);
  if (!Number.isInteger(step) || step < 0 || step > maxStep) {
    throw new ApiError(400, `Step must be an integer between 0 and ${maxStep}`);
  }

  session.step = step;
  session.lastActivityAt = new Date().toISOString();
  resetTtlTimer(session);
  return session;
}

/**
 * Hands controller role to an online editor or owner.
 */
export function handoverControl(room, actorId, sessionId, toUserId) {
  const roomId = room.roomId;
  const session = activeSessions.get(roomId);
  if (!session || session.sessionId !== sessionId) {
    throw new ApiError(404, 'Debug session not found');
  }

  const isOwner = room.ownerId.toString() === actorId;
  if (session.controllerUserId !== actorId && !isOwner) {
    throw new ApiError(403, 'Only the controller or room owner can hand over control');
  }

  const targetMember = room.members.find((m) => m.userId.toString() === toUserId);
  if (!targetMember || targetMember.role === 'viewer') {
    throw new ApiError(400, 'Target user must be an editor or owner');
  }

  const onlineUsers = presenceService.getOnlineUsers(roomId);
  const onlineTarget = onlineUsers.find((u) => u.userId === toUserId);
  if (!onlineTarget) {
    throw new ApiError(400, 'Target user must be online in this room');
  }

  if (session.graceTimer) {
    clearTimeout(session.graceTimer);
    session.graceTimer = null;
  }

  const controller = {
    id: onlineTarget.userId,
    name: onlineTarget.name,
    avatar: onlineTarget.avatar || '',
    color: onlineTarget.color,
  };
  session.controllerUserId = onlineTarget.userId;
  session.startedBy = controller;
  session.lastActivityAt = new Date().toISOString();
  resetTtlTimer(session);

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('debug:controller', {
      sessionId: session.sessionId,
      controller,
    });
  }

  return controller;
}

/**
 * Forcefully hands control to the room owner.
 */
export function takeControl(room, ownerUser, sessionId) {
  const roomId = room.roomId;
  const ownerId = ownerUser.id || ownerUser._id?.toString();
  const session = activeSessions.get(roomId);
  if (!session || session.sessionId !== sessionId) {
    throw new ApiError(404, 'Debug session not found');
  }
  if (room.ownerId.toString() !== ownerId) {
    throw new ApiError(403, 'Only the room owner can take control');
  }

  if (session.graceTimer) {
    clearTimeout(session.graceTimer);
    session.graceTimer = null;
  }

  const controller = {
    id: ownerId,
    name: ownerUser.name,
    avatar: ownerUser.avatar || '',
    color: ownerUser.color,
  };
  session.controllerUserId = ownerId;
  session.startedBy = controller;
  session.lastActivityAt = new Date().toISOString();
  resetTtlTimer(session);

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('debug:controller', {
      sessionId: session.sessionId,
      controller,
    });
  }

  return controller;
}

export function getControllerId(roomId, sessionId) {
  const session = activeSessions.get(roomId);
  if (!session || session.sessionId !== sessionId) return null;
  return session.controllerUserId;
}

/**
 * Starts the controller disconnect grace timer; hands off to online owner or ends session on expiry.
 */
export function handleControllerDisconnect(roomId, userId, getOwnerOnlineFn) {
  const session = activeSessions.get(roomId);
  if (!session || session.controllerUserId !== userId) return;

  if (session.graceTimer) clearTimeout(session.graceTimer);
  session.graceTimer = setTimeout(async () => {
    const current = activeSessions.get(roomId);
    if (!current || current.controllerUserId !== userId) return;

    const ownerOnline = await getOwnerOnlineFn?.(roomId);
    if (ownerOnline && ownerOnline.userId !== userId) {
      const controller = {
        id: ownerOnline.userId,
        name: ownerOnline.name,
        avatar: ownerOnline.avatar || '',
        color: ownerOnline.color,
      };
      current.controllerUserId = ownerOnline.userId;
      current.startedBy = controller;
      const io = getIO();
      if (io) {
        io.to(getRoomChannel(roomId)).emit('debug:controller', {
          sessionId: current.sessionId,
          controller,
        });
      }
    } else {
      endSessionInternal(roomId, 'controller-left');
    }
  }, env.DEBUG_CONTROLLER_GRACE_MS);
}

export function handleControllerReconnect(roomId, userId) {
  const session = activeSessions.get(roomId);
  if (session && session.controllerUserId === userId && session.graceTimer) {
    clearTimeout(session.graceTimer);
    session.graceTimer = null;
  }
}

export function handleUserRemovedOrDemoted(room, userId, reason = 'kicked') {
  const roomId = room.roomId;
  const session = activeSessions.get(roomId);
  if (!session || session.controllerUserId !== userId) return;

  const ownerId = room.ownerId.toString();
  const onlineUsers = presenceService.getOnlineUsers(roomId);
  const ownerOnline = onlineUsers.find((u) => u.userId === ownerId && u.userId !== userId);

  if (ownerOnline) {
    const controller = {
      id: ownerOnline.userId,
      name: ownerOnline.name,
      avatar: ownerOnline.avatar || '',
      color: ownerOnline.color,
    };
    session.controllerUserId = ownerOnline.userId;
    session.startedBy = controller;
    const io = getIO();
    if (io) {
      io.to(getRoomChannel(roomId)).emit('debug:controller', {
        sessionId: session.sessionId,
        controller,
      });
    }
  } else {
    endSessionInternal(roomId, reason);
  }
}

export function handleRoomDeleted(roomId) {
  endSessionInternal(roomId, 'room-deleted');
}

export function handleRoomRestored(roomId) {
  endSessionInternal(roomId, 'replaced');
}

/**
 * Extracts sanitized debugger state at a given step from the server-stored trace for AI context.
 */
export function getStepContextForAI(roomId, sessionId, stepIndex) {
  const session = activeSessions.get(roomId);
  if (!session || session.sessionId !== sessionId) return null;

  try {
    const trace = JSON.parse(zlib.gunzipSync(session.traceGz, { maxOutputLength: MAX_INFLATED_BYTES }).toString('utf8'));
    const clampedIdx = Math.max(0, Math.min(stepIndex, trace.steps.length - 1));
    const step = trace.steps[clampedIdx];
    if (!step) return null;

    const filePath = trace.files[step.f]?.path || session.meta.entryPath;
    const [outLen, errLen] = step.o || [0, 0];

    return {
      language: trace.language,
      stepNumber: clampedIdx + 1,
      totalSteps: trace.steps.length,
      status: trace.status,
      filePath,
      line: step.l,
      event: step.ev,
      functionName: step.fn,
      callStack: (step.st || []).slice(0, 10).map((fr) => ({
        fn: fr.fn,
        filePath: trace.files[fr.f]?.path || '',
        line: fr.l,
        vars: (fr.vars || []).slice(0, 15).map((v) => ({ n: v.n, t: v.t, v: v.v })),
      })),
      globals: (step.g || []).slice(0, 15).map((v) => ({ n: v.n, t: v.t, v: v.v })),
      stdoutTail: (trace.stdout || '').slice(0, outLen).slice(-800),
      stderrTail: (trace.stderr || '').slice(0, errLen).slice(-800),
    };
  } catch {
    return null;
  }
}
