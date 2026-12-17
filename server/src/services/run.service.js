import mongoose from 'mongoose';
import { File } from '../models/File.js';
import { Run } from '../models/Run.js';
import { ApiError } from '../utils/ApiError.js';
import * as activityService from './activity.service.js';
import { getIO, getRoomChannel } from './socketServer.js';

const MAX_OUTPUT_BYTES = 64 * 1024; // 64 KB per stream
const MAX_RUNS_PER_MINUTE = 10;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_RUN_HISTORY_PER_ROOM = 50;
const USER_PUBLIC_FIELDS = '_id name avatar color';

// Map<userId, number[]> timestamps of recent runs
const userRunTimestamps = new Map();

function checkUserRunRateLimit(userId) {
  const now = Date.now();
  const key = String(userId);
  const recent = (userRunTimestamps.get(key) || []).filter((ts) => now - ts < RATE_WINDOW_MS);

  if (recent.length >= MAX_RUNS_PER_MINUTE) {
    userRunTimestamps.set(key, recent);
    throw new ApiError(429, 'Run rate limit exceeded (max 10 runs per minute). Please wait.');
  }

  recent.push(now);
  userRunTimestamps.set(key, recent);
}

function truncateUtf8(str = '', maxBytes = MAX_OUTPUT_BYTES) {
  const buf = Buffer.from(String(str), 'utf8');
  if (buf.length <= maxBytes) {
    return { text: String(str), truncated: false };
  }
  const sliced = buf.subarray(0, maxBytes).toString('utf8');
  return { text: sliced, truncated: true };
}

function formatRun(runDoc, { previewOnly = false, minimalPrivate = false } = {}) {
  const userObj =
    runDoc.userId && typeof runDoc.userId === 'object' && runDoc.userId._id
      ? {
          _id: runDoc.userId._id.toString(),
          id: runDoc.userId._id.toString(),
          name: runDoc.userId.name,
          avatar: runDoc.userId.avatar || '',
          color: runDoc.userId.color,
        }
      : { _id: String(runDoc.userId), id: String(runDoc.userId) };

  const base = {
    _id: runDoc._id.toString(),
    roomId: runDoc.roomId,
    userId: userObj._id,
    user: userObj,
    language: runDoc.language,
    entryFile: runDoc.entryFile,
    status: runDoc.status,
    shared: Boolean(runDoc.shared),
    source: runDoc.source || 'browser',
    createdAt: runDoc.createdAt,
    finishedAt: runDoc.finishedAt || null,
  };

  if (minimalPrivate) {
    return base;
  }

  if (previewOnly) {
    return {
      ...base,
      exitCode: runDoc.exitCode ?? null,
      timeMs: runDoc.timeMs ?? null,
      memoryKb: runDoc.memoryKb ?? null,
      truncated: Boolean(runDoc.truncated),
      stdoutPreview: (runDoc.stdout || '').slice(0, 120),
      stderrPreview: (runDoc.stderr || '').slice(0, 120),
    };
  }

  return {
    ...base,
    stdin: runDoc.stdin || '',
    stdout: runDoc.stdout || '',
    stderr: runDoc.stderr || '',
    compileOutput: runDoc.compileOutput || '',
    truncated: Boolean(runDoc.truncated),
    exitCode: runDoc.exitCode ?? null,
    timeMs: runDoc.timeMs ?? null,
    memoryKb: runDoc.memoryKb ?? null,
  };
}

async function pruneRoomRuns(roomId) {
  const overflow = await Run.find({ roomId })
    .sort({ createdAt: -1 })
    .skip(MAX_RUN_HISTORY_PER_ROOM)
    .select('_id')
    .lean();

  if (overflow.length > 0) {
    await Run.deleteMany({ _id: { $in: overflow.map((d) => d._id) } });
  }
}

/**
 * Records a completed browser-sandbox execution result sent by the client.
 * Treats all fields as untrusted: checks file membership, truncates streams to 64 KB,
 * enforces per-user rate limits, stores the Run, and broadcasts run:result.
 *
 * @param {import('mongoose').Document} room
 * @param {import('mongoose').Document} user
 * @param {object} payload
 * @returns {Promise<object>}
 */
export async function recordBrowserRun(
  room,
  user,
  {
    fileId,
    language,
    stdin = '',
    shared = true,
    status,
    stdout = '',
    stderr = '',
    truncated = false,
    exitCode = null,
    timeMs = null,
  }
) {
  const userIdStr = user._id.toString();
  const roomId = room.roomId;

  if (!mongoose.Types.ObjectId.isValid(fileId)) {
    throw new ApiError(400, 'Invalid file ID');
  }

  checkUserRunRateLimit(userIdStr);

  const entryFile = await File.findOne({ _id: fileId, roomId, type: 'file' })
    .select('path')
    .lean();
  if (!entryFile) {
    throw new ApiError(404, 'Entry file not found in this room');
  }

  const outRes = truncateUtf8(stdout, MAX_OUTPUT_BYTES);
  const errRes = truncateUtf8(stderr, MAX_OUTPUT_BYTES);
  const isTruncated = Boolean(truncated || outRes.truncated || errRes.truncated);

  const runDoc = await Run.create({
    roomId,
    userId: user._id,
    language,
    entryFile: entryFile.path,
    stdin: String(stdin).slice(0, 10240),
    status,
    stdout: outRes.text,
    stderr: errRes.text,
    compileOutput: '',
    truncated: isTruncated,
    exitCode,
    timeMs,
    memoryKb: null,
    shared: Boolean(shared),
    source: 'browser',
    finishedAt: new Date(),
  });

  await pruneRoomRuns(roomId);
  await runDoc.populate('userId', USER_PUBLIC_FIELDS);

  const formatted = formatRun(runDoc);
  const runId = runDoc._id.toString();
  const io = getIO();
  const channel = getRoomChannel(roomId);

  if (io) {
    if (shared) {
      io.to(channel).emit('run:result', {
        roomId,
        runId,
        run: formatted,
      });
    } else {
      io.to(`user:${userIdStr}`).emit('run:result', {
        roomId,
        runId,
        run: formatted,
      });
      io.to(channel)
        .except(`user:${userIdStr}`)
        .emit('run:result', {
          roomId,
          runId,
          run: formatRun(runDoc, { minimalPrivate: true }),
        });
    }
  }

  await activityService.logActivity(roomId, userIdStr, 'run.started', {
    filePath: entryFile.path,
    language,
  });

  return formatted;
}

/**
 * Lists recent runs for a room visible to the requester (shared runs + own private runs).
 * @param {string} roomId
 * @param {string} requesterId
 * @param {number} [limit=20]
 * @returns {Promise<Array<object>>}
 */
export async function listRuns(roomId, requesterId, limit = 20) {
  const runs = await Run.find({
    roomId,
    $or: [{ shared: true }, { userId: requesterId }],
  })
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('userId', USER_PUBLIC_FIELDS)
    .lean();

  return runs.map((r) => formatRun(r, { previewOnly: true }));
}

/**
 * Retrieves full details of a single run if visible to the requester.
 * @param {string} roomId
 * @param {string} runId
 * @param {string} requesterId
 * @returns {Promise<object>}
 */
export async function getRunById(roomId, runId, requesterId) {
  if (!mongoose.Types.ObjectId.isValid(runId)) {
    throw new ApiError(400, 'Invalid run ID');
  }

  const run = await Run.findOne({ _id: runId, roomId })
    .populate('userId', USER_PUBLIC_FIELDS)
    .lean();

  if (!run) {
    throw new ApiError(404, 'Run not found');
  }

  const ownerId = run.userId?._id ? run.userId._id.toString() : String(run.userId);
  if (!run.shared && ownerId !== String(requesterId)) {
    throw new ApiError(403, 'This run is private to its author');
  }

  return formatRun(run);
}

/**
 * Marks any orphaned queued/running runs as error on server startup.
 * @returns {Promise<void>}
 */
export async function markStaleRunsAsError() {
  await Run.updateMany(
    { status: { $in: ['queued', 'running'] } },
    {
      $set: {
        status: 'error',
        stderr: 'Execution interrupted by server restart',
        finishedAt: new Date(),
      },
    }
  );
}

/**
 * Deletes all run history for a deleted room.
 * @param {string} roomId
 * @returns {Promise<void>}
 */
export async function deleteRoomRuns(roomId) {
  await Run.deleteMany({ roomId });
}

export function resetRunRateLimitsForTest() {
  userRunTimestamps.clear();
}
