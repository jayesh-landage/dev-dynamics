import mongoose from 'mongoose';
import * as Y from 'yjs';
import { env } from '../../config/env.js';
import { File } from '../../models/File.js';
import { Room } from '../../models/Room.js';
import { RoomDoc } from '../../models/RoomDoc.js';
import { yjsLogger } from '../../utils/logger.js';
import { scheduleIndexFile } from '../rag/indexer.js';
import { markRoomEdited } from '../snapshot.service.js';

const lastRoomTouch = new Map();

// Map<roomId, { debounceTimer: NodeJS.Timeout|null, maxWaitTimer: NodeJS.Timeout|null, saving: Promise<void>|null }>
const pendingSaves = new Map();

function clearRoomTimers(roomId) {
  const state = pendingSaves.get(roomId);
  if (!state) return;
  if (state.debounceTimer) {
    clearTimeout(state.debounceTimer);
    state.debounceTimer = null;
  }
  if (state.maxWaitTimer) {
    clearTimeout(state.maxWaitTimer);
    state.maxWaitTimer = null;
  }
}

/**
 * Loads the persisted Yjs binary state for a room from MongoDB, if present.
 * @param {string} roomId
 * @returns {Promise<Uint8Array|null>}
 */
export async function loadRoomDocState(roomId) {
  const record = await RoomDoc.findOne({ roomId }).select('state').lean();
  if (!record?.state) return null;
  return new Uint8Array(record.state.buffer || record.state);
}

/**
 * Persists the current Y.Doc state to RoomDoc and snapshots each file's Y.Text into File.content.
 * @param {string} roomId
 * @param {Y.Doc} doc
 * @returns {Promise<void>}
 */
export async function flush(roomId, doc) {
  clearRoomTimers(roomId);

  const entry = pendingSaves.get(roomId) || {
    debounceTimer: null,
    maxWaitTimer: null,
    saving: null,
  };

  // Serialize concurrent flushes for the same room
  if (entry.saving) {
    await entry.saving;
  }

  const runSave = async () => {
    try {
      const encoded = Y.encodeStateAsUpdate(doc);
      if (encoded.byteLength > env.YJS_MAX_DOC_BYTES) {
        yjsLogger.error(
          `Refusing to persist room ${roomId}: state size ${encoded.byteLength} exceeds limit ${env.YJS_MAX_DOC_BYTES}`
        );
        return;
      }

      await RoomDoc.updateOne(
        { roomId },
        { $set: { state: Buffer.from(encoded) } },
        { upsert: true }
      );

      const now = new Date();
      const bulkOps = [];
      const changedFileIds = [];

      for (const key of doc.share.keys()) {
        if (!key.startsWith('file:')) continue;
        const fileId = key.slice(5);
        if (!mongoose.Types.ObjectId.isValid(fileId)) continue;

        const text = doc.getText(key).toString();
        changedFileIds.push(fileId);
        bulkOps.push({
          updateOne: {
            filter: { _id: new mongoose.Types.ObjectId(fileId), roomId },
            update: { $set: { content: text, updatedAt: now } },
          },
        });
      }

      if (bulkOps.length > 0) {
        await File.bulkWrite(bulkOps, { ordered: false });
        markRoomEdited(roomId);
        const lastTouch = lastRoomTouch.get(roomId) || 0;
        if (Date.now() - lastTouch > 30000) {
          lastRoomTouch.set(roomId, Date.now());
          await Room.updateOne({ roomId }, { $set: { updatedAt: now } }).catch(() => {});
        }
        for (const fId of changedFileIds) {
          scheduleIndexFile(roomId, fId);
        }
      }

      yjsLogger.info(`Flushed room ${roomId}`, `(${encoded.byteLength} bytes, ${bulkOps.length} files)`);
    } catch (error) {
      yjsLogger.error(`Failed to flush room ${roomId}`, error);
    }
  };

  const savingPromise = runSave().finally(() => {
    const current = pendingSaves.get(roomId);
    if (current && current.saving === savingPromise) {
      current.saving = null;
      if (!current.debounceTimer && !current.maxWaitTimer) {
        pendingSaves.delete(roomId);
      }
    }
  });

  entry.saving = savingPromise;
  pendingSaves.set(roomId, entry);
  await savingPromise;
}

/**
 * Schedules a debounced persistence flush (2s debounce, 10s max wait by default).
 * @param {string} roomId
 * @param {Y.Doc} doc
 */
export function scheduleSave(roomId, doc) {
  let entry = pendingSaves.get(roomId);
  if (!entry) {
    entry = { debounceTimer: null, maxWaitTimer: null, saving: null };
    pendingSaves.set(roomId, entry);
  }

  if (entry.debounceTimer) {
    clearTimeout(entry.debounceTimer);
  }

  entry.debounceTimer = setTimeout(() => {
    flush(roomId, doc);
  }, env.YJS_SAVE_DEBOUNCE_MS);

  if (!entry.maxWaitTimer) {
    entry.maxWaitTimer = setTimeout(() => {
      flush(roomId, doc);
    }, env.YJS_SAVE_MAX_WAIT_MS);
  }
}

/**
 * Cancels any scheduled saves for a room (used when a room is deleted).
 * @param {string} roomId
 */
export function cancelScheduledSave(roomId) {
  clearRoomTimers(roomId);
  pendingSaves.delete(roomId);
}

