import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { WebSocket } from 'ws';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { File } from '../../models/File.js';
import { Room } from '../../models/Room.js';
import { yjsLogger } from '../../utils/logger.js';
import { createDefaultFile } from '../file.service.js';
import { flushAutoSnapshotIfDirty } from '../snapshot.service.js';
import * as yjsPersistence from './yjsPersistence.js';

export const MESSAGE_SYNC = 0;
export const MESSAGE_AWARENESS = 1;

const IDLE_UNLOAD_DELAY_MS = 5000;

// Map<roomId, { doc, awareness, conns: Map<WebSocket, { userId, role, controlledIds: Set<number> }>, unloadTimer: NodeJS.Timeout|null }>
const activeDocs = new Map();
const loadingDocs = new Map();

/**
 * Safely sends a binary Yjs message over an open WebSocket connection.
 * @param {WebSocket} conn
 * @param {Uint8Array} message
 */
export function sendMessage(conn, message) {
  if (conn.readyState === WebSocket.OPEN) {
    try {
      conn.send(message);
    } catch (error) {
      yjsLogger.error('WebSocket send failed', error);
    }
  }
}

/**
 * Seeds any unseeded file Y.Text entries from File.content inside a single server transaction
 * so concurrent joining clients never duplicate starter code.
 * @param {string} roomId
 * @param {Y.Doc} doc
 */
async function seedRoomFiles(roomId, doc) {
  let files = await File.find({ roomId }).select('_id content').lean();

  if (files.length === 0) {
    const room = await Room.findOne({ roomId }).select('language').lean();
    await createDefaultFile(roomId, room?.language || 'javascript');
    files = await File.find({ roomId }).select('_id content').lean();
  }

  const meta = doc.getMap('meta');

  doc.transact(() => {
    for (const file of files) {
      const fileId = file._id.toString();
      const seedKey = `seeded:${fileId}`;
      const yText = doc.getText(`file:${fileId}`);

      if (!meta.get(seedKey)) {
        if (yText.length === 0 && file.content) {
          yText.insert(0, file.content);
        }
        meta.set(seedKey, true);
      }
    }
  }, 'persistence');
}

/**
 * Loads or returns an in-memory Y.Doc + Awareness bundle for a room.
 * Deduplicates concurrent first-time loads for the same roomId.
 * @param {string} roomId
 * @returns {Promise<{ doc: Y.Doc, awareness: awarenessProtocol.Awareness, conns: Map<WebSocket, object>, unloadTimer: NodeJS.Timeout|null }>}
 */
export async function getOrLoadDoc(roomId) {
  const existing = activeDocs.get(roomId);
  if (existing) {
    if (existing.unloadTimer) {
      clearTimeout(existing.unloadTimer);
      existing.unloadTimer = null;
    }
    return existing;
  }

  if (loadingDocs.has(roomId)) {
    return loadingDocs.get(roomId);
  }

  const loadPromise = (async () => {
    const doc = new Y.Doc();
    const awareness = new awarenessProtocol.Awareness(doc);
    awareness.setLocalState(null);

    const conns = new Map();
    const entry = { doc, awareness, conns, unloadTimer: null };

    const persistedState = await yjsPersistence.loadRoomDocState(roomId);
    if (persistedState) {
      Y.applyUpdate(doc, persistedState, 'persistence');
      yjsLogger.info(`Loaded room ${roomId} from RoomDoc`, `(${persistedState.byteLength} bytes)`);
    } else {
      yjsLogger.info(`Initialized fresh Y.Doc for room ${roomId}`);
    }

    await seedRoomFiles(roomId, doc);

    doc.on('update', (update, origin) => {
      if (origin !== 'persistence') {
        yjsPersistence.scheduleSave(roomId, doc);
      }

      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);

      for (const conn of conns.keys()) {
        if (conn !== origin) {
          sendMessage(conn, message);
        }
      }
    });

    awareness.on('update', ({ added, updated, removed }, origin) => {
      const changedClients = added.concat(updated, removed);

      if (origin && conns.has(origin)) {
        const connInfo = conns.get(origin);
        for (const clientId of added) connInfo.controlledIds.add(clientId);
        for (const clientId of removed) connInfo.controlledIds.delete(clientId);
      }

      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(awareness, changedClients)
      );
      const message = encoding.toUint8Array(encoder);

      for (const conn of conns.keys()) {
        sendMessage(conn, message);
      }
    });

    activeDocs.set(roomId, entry);
    return entry;
  })().finally(() => {
    loadingDocs.delete(roomId);
  });

  loadingDocs.set(roomId, loadPromise);
  return loadPromise;
}

/**
 * Registers an authenticated WebSocket connection on an active room doc.
 * @param {string} roomId
 * @param {WebSocket} ws
 * @param {{ userId: string, role: string }} meta
 * @returns {{ userId: string, role: string, controlledIds: Set<number> }|null}
 */
export function registerConnection(roomId, ws, { userId, role }) {
  const entry = activeDocs.get(roomId);
  if (!entry) return null;

  if (entry.unloadTimer) {
    clearTimeout(entry.unloadTimer);
    entry.unloadTimer = null;
  }

  const connInfo = {
    userId: String(userId),
    role,
    controlledIds: new Set(),
  };
  entry.conns.set(ws, connInfo);
  yjsLogger.info(`Client connected to room ${roomId}`, `user=${userId} role=${role} conns=${entry.conns.size}`);
  return connInfo;
}

/**
 * Removes a WebSocket connection, clears its awareness states, and schedules idle unload
 * after flushing to MongoDB when the last connection closes.
 * @param {string} roomId
 * @param {WebSocket} ws
 * @returns {Promise<void>}
 */
export async function removeConnection(roomId, ws) {
  const entry = activeDocs.get(roomId);
  if (!entry) return;

  const connInfo = entry.conns.get(ws);
  if (!connInfo) return;

  entry.conns.delete(ws);

  if (connInfo.controlledIds.size > 0) {
    awarenessProtocol.removeAwarenessStates(
      entry.awareness,
      Array.from(connInfo.controlledIds),
      null
    );
  }

  yjsLogger.info(
    `Client disconnected from room ${roomId}`,
    `user=${connInfo.userId} remaining=${entry.conns.size}`
  );

  if (entry.conns.size === 0) {
    await yjsPersistence.flush(roomId, entry.doc);
    await flushAutoSnapshotIfDirty(roomId);

    entry.unloadTimer = setTimeout(() => {
      const latest = activeDocs.get(roomId);
      if (latest && latest.conns.size === 0) {
        latest.awareness.destroy();
        latest.doc.destroy();
        activeDocs.delete(roomId);
        yjsLogger.info(`Unloaded idle doc for room ${roomId}`);
      }
    }, IDLE_UNLOAD_DELAY_MS);
  }
}

/**
 * Updates the role on all active Yjs connections for a user in a room so
 * editor/viewer transitions take effect immediately without reconnecting.
 * @param {string} roomId
 * @param {string} userId
 * @param {'owner'|'editor'|'viewer'} role
 */
export function updateConnectionRole(roomId, userId, role) {
  const entry = activeDocs.get(roomId);
  if (!entry) return;

  const targetId = String(userId);
  for (const connInfo of entry.conns.values()) {
    if (connInfo.userId === targetId) {
      connInfo.role = role;
    }
  }
}

/**
 * Force-closes all active Yjs WebSocket connections for a user in a room (kick/leave).
 * @param {string} roomId
 * @param {string} userId
 */
export function closeUserConnections(roomId, userId) {
  const entry = activeDocs.get(roomId);
  if (!entry) return;

  const targetId = String(userId);
  for (const [ws, connInfo] of entry.conns.entries()) {
    if (connInfo.userId === targetId) {
      ws.close(4003, 'Access removed');
    }
  }
}

/**
 * Closes all connections for a deleted room, cancels pending saves, and unloads the doc.
 * @param {string} roomId
 */
export function closeRoomConnections(roomId) {
  yjsPersistence.cancelScheduledSave(roomId);
  const entry = activeDocs.get(roomId);
  if (!entry) return;

  if (entry.unloadTimer) {
    clearTimeout(entry.unloadTimer);
    entry.unloadTimer = null;
  }

  for (const ws of entry.conns.keys()) {
    ws.close(4004, 'Room deleted');
  }
  entry.conns.clear();
  entry.awareness.destroy();
  entry.doc.destroy();
  activeDocs.delete(roomId);
}

/**
 * Flushes all currently loaded Y.Docs to MongoDB (used on graceful shutdown).
 * @returns {Promise<void>}
 */
export async function flushAllDocs() {
  const flushTasks = [];
  for (const [roomId, entry] of activeDocs.entries()) {
    if (entry.unloadTimer) {
      clearTimeout(entry.unloadTimer);
      entry.unloadTimer = null;
    }
    flushTasks.push(yjsPersistence.flush(roomId, entry.doc));
  }
  await Promise.all(flushTasks);
}

/**
 * Flushes a single room's live Y.Doc to MongoDB if currently loaded in memory.
 * @param {string} roomId
 * @returns {Promise<void>}
 */
export async function flushRoomIfLoaded(roomId) {
  const entry = activeDocs.get(roomId);
  if (!entry) return;
  await yjsPersistence.flush(roomId, entry.doc);
}

/**
 * Clears a deleted file's Y.Text and seed flag from the live room Y.Doc.
 * @param {string} roomId
 * @param {string} fileId
 */
export function removeFileText(roomId, fileId) {
  const entry = activeDocs.get(roomId);
  if (!entry) return;

  entry.doc.transact(() => {
    const yText = entry.doc.getText(`file:${fileId}`);
    if (yText.length > 0) {
      yText.delete(0, yText.length);
    }
    entry.doc.getMap('meta').delete(`seeded:${fileId}`);
    const bpMap = entry.doc.getMap('breakpoints');
    for (const [bpId, bp] of bpMap.entries()) {
      if (bp?.fileId === fileId) {
        bpMap.delete(bpId);
      }
    }
  }, 'file-delete');

  yjsPersistence.scheduleSave(roomId, entry.doc);
}

/**
 * Computes the current binary size of a room's Y.Doc state.
 * @param {Y.Doc} doc
 * @returns {number}
 */
export function getDocStateSize(doc) {
  return Y.encodeStateAsUpdate(doc).byteLength;
}

/**
 * Reads the sync subtype from a raw sync message buffer without mutating the caller's decoder.
 * @param {Uint8Array} rawMessage
 * @returns {{ messageType: number, syncSubtype: number|null }}
 */
export function inspectMessageHeader(rawMessage) {
  const decoder = decoding.createDecoder(rawMessage);
  const messageType = decoding.readVarUint(decoder);
  const syncSubtype = messageType === MESSAGE_SYNC ? decoding.readVarUint(decoder) : null;
  return { messageType, syncSubtype };
}

