import mongoose from 'mongoose';
import { Activity } from '../models/Activity.js';
import { logger } from '../utils/logger.js';
import { getIO, getRoomChannel } from './socketServer.js';

const ACTOR_FIELDS = '_id name avatar color';
const JOIN_COALESCE_MS = 10 * 60 * 1000;
const FILE_CREATE_COALESCE_MS = 5 * 1000;

function formatActivity(doc) {
  const actor =
    doc.actorId && typeof doc.actorId === 'object' && doc.actorId._id
      ? {
          _id: doc.actorId._id.toString(),
          name: doc.actorId.name,
          avatar: doc.actorId.avatar || '',
          color: doc.actorId.color,
        }
      : null;

  return {
    _id: doc._id.toString(),
    roomId: doc.roomId,
    type: doc.type,
    actor,
    meta: doc.meta || {},
    createdAt: doc.createdAt,
  };
}

/**
 * Logs a room activity event, coalesces noisy bursts, and emits "activity:new".
 * Never throws into callers.
 *
 * @param {string} roomId
 * @param {string|null} actorId
 * @param {string} type
 * @param {object} [meta={}]
 */
export async function logActivity(roomId, actorId, type, meta = {}) {
  try {
    if (!roomId || !type) return null;

    if (type === 'member.joined' && actorId) {
      const recentJoin = await Activity.exists({
        roomId,
        actorId,
        type: 'member.joined',
        createdAt: { $gte: new Date(Date.now() - JOIN_COALESCE_MS) },
      });
      if (recentJoin) return null;
    }

    if (type === 'file.created' && actorId) {
      const recentCreate = await Activity.findOne({
        roomId,
        actorId,
        type: 'file.created',
        createdAt: { $gte: new Date(Date.now() - FILE_CREATE_COALESCE_MS) },
      }).sort({ createdAt: -1 });

      if (recentCreate) {
        const nextCount = (recentCreate.meta?.count || 1) + 1;
        recentCreate.meta = {
          ...recentCreate.meta,
          count: nextCount,
        };
        await recentCreate.save();
        await recentCreate.populate('actorId', ACTOR_FIELDS);
        const formatted = formatActivity(recentCreate);
        getIO()?.to(getRoomChannel(roomId)).emit('activity:new', {
          roomId,
          activity: formatted,
          coalesced: true,
        });
        return formatted;
      }
    }

    const created = await Activity.create({
      roomId,
      actorId: actorId || null,
      type,
      meta,
    });
    await created.populate('actorId', ACTOR_FIELDS);
    const formatted = formatActivity(created);

    getIO()?.to(getRoomChannel(roomId)).emit('activity:new', {
      roomId,
      activity: formatted,
    });

    return formatted;
  } catch (error) {
    logger.warn({ roomId, type, err: error?.message }, 'Failed to log activity');
    return null;
  }
}

/**
 * Lists room activities using cursor pagination (newest first).
 */
export async function listActivity(roomId, { before, limit = 30, category } = {}) {
  const query = { roomId };

  if (category && category !== 'all') {
    const prefixMap = {
      files: /^file\./,
      runs: /^(run|debug)\./,
      members: /^(member|room)\./,
      snapshots: /^snapshot\./,
    };
    if (prefixMap[category]) {
      query.type = prefixMap[category];
    }
  }

  if (before && mongoose.Types.ObjectId.isValid(before)) {
    query._id = { $lt: new mongoose.Types.ObjectId(before) };
  }

  const docs = await Activity.find(query)
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .populate('actorId', ACTOR_FIELDS)
    .lean();

  const hasMore = docs.length > limit;
  const page = hasMore ? docs.slice(0, limit) : docs;

  return {
    activities: page.map(formatActivity),
    hasMore,
  };
}

export async function deleteRoomActivities(roomId) {
  await Activity.deleteMany({ roomId });
}
