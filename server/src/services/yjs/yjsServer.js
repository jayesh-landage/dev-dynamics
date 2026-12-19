import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { WebSocket, WebSocketServer } from 'ws';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import { env } from '../../config/env.js';
import { Room } from '../../models/Room.js';
import { User } from '../../models/User.js';
import { yjsLogger } from '../../utils/logger.js';
import { verifyAccessToken } from '../token.service.js';
import * as docManager from './docManager.js';

const PING_INTERVAL_MS = 30000;
const YJS_PATH_PREFIX = '/yjs/';
const MAX_YJS_CONNS_PER_USER = 10;

function isAllowedWsOrigin(originHeader) {
  if (!originHeader) return true; // Allowed only when token + room membership are valid
  try {
    const allowedOrigin = new URL(env.CLIENT_URL).origin;
    const reqOrigin = new URL(originHeader).origin;
    return reqOrigin === allowedOrigin;
  } catch {
    return false;
  }
}

function countUserConnections(wss, userId) {
  let count = 0;
  for (const client of wss.clients) {
    if (client.userId === userId && client.readyState !== WebSocket.CLOSED) {
      count += 1;
    }
  }
  return count;
}

/**
 * Sends a raw HTTP rejection response and destroys the upgrade socket.
 * @param {import('node:stream').Duplex} socket
 * @param {number} statusCode
 * @param {string} statusText
 */
function rejectUpgrade(socket, statusCode, statusText) {
  if (!socket.destroyed) {
    socket.write(`HTTP/1.1 ${statusCode} ${statusText}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  }
}

/**
 * Initializes the Yjs WebSocket server on the shared HTTP server for /yjs/:roomId upgrades.
 * @param {import('node:http').Server} httpServer
 * @returns {{ wss: WebSocketServer, close: () => Promise<void> }}
 */
export function initYjsServer(httpServer) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 1024 * 1024, // 1 MB per message
  });

  const pingInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (client.isAlive === false) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, PING_INTERVAL_MS);

  wss.on('connection', async (ws, _req, { roomId, userId, role }) => {
    ws.binaryType = 'arraybuffer';
    ws.isAlive = true;

    let entry = null;
    let connInfo = null;
    const queuedMessages = [];

    const handleMessage = (rawData) => {
      try {
        const data = rawData instanceof Uint8Array ? rawData : new Uint8Array(rawData);
        const { messageType, syncSubtype } = docManager.inspectMessageHeader(data);

        if (messageType === docManager.MESSAGE_SYNC) {
          // Enforce read-only for viewers: answer sync step 1, drop step 2 & updates silently
          const isWriteOperation =
            syncSubtype === syncProtocol.messageYjsSyncStep2 ||
            syncSubtype === syncProtocol.messageYjsUpdate;

          if (isWriteOperation && connInfo.role === 'viewer') {
            return;
          }

          if (
            isWriteOperation &&
            docManager.getDocStateSize(entry.doc) + data.byteLength > env.YJS_MAX_DOC_BYTES
          ) {
            yjsLogger.error(`Room ${roomId} exceeded YJS_MAX_DOC_BYTES; closing connection`);
            ws.close(1009, 'Document exceeds maximum size');
            return;
          }

          const decoder = decoding.createDecoder(data);
          decoding.readVarUint(decoder); // consume MESSAGE_SYNC
          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, docManager.MESSAGE_SYNC);
          syncProtocol.readSyncMessage(decoder, encoder, entry.doc, ws);

          if (encoding.length(encoder) > 1) {
            docManager.sendMessage(ws, encoding.toUint8Array(encoder));
          }
        } else if (messageType === docManager.MESSAGE_AWARENESS) {
          const decoder = decoding.createDecoder(data);
          decoding.readVarUint(decoder); // consume MESSAGE_AWARENESS
          awarenessProtocol.applyAwarenessUpdate(
            entry.awareness,
            decoding.readVarUint8Array(decoder),
            ws
          );
        }
      } catch (error) {
        yjsLogger.error(`Malformed Yjs message in room ${roomId}`, error);
      }
    };

    // Register listeners synchronously so frames sent immediately after WS open are buffered
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (rawData) => {
      if (!entry || !connInfo) {
        queuedMessages.push(rawData);
        return;
      }
      handleMessage(rawData);
    });

    ws.on('close', () => {
      docManager.removeConnection(roomId, ws);
    });

    ws.on('error', (error) => {
      yjsLogger.error(`WebSocket error in room ${roomId}`, error);
    });

    try {
      entry = await docManager.getOrLoadDoc(roomId);
      if (ws.readyState !== WebSocket.OPEN) return;

      if (docManager.getDocStateSize(entry.doc) > env.YJS_MAX_DOC_BYTES) {
        yjsLogger.error(`Doc size limit exceeded on connect for room ${roomId}`);
        ws.close(1009, 'Document exceeds maximum size');
        return;
      }

      connInfo = docManager.registerConnection(roomId, ws, { userId, role });
      if (!connInfo) {
        ws.close(1011, 'Failed to initialize room document');
        return;
      }

      // Send Sync Step 1
      const syncEncoder = encoding.createEncoder();
      encoding.writeVarUint(syncEncoder, docManager.MESSAGE_SYNC);
      syncProtocol.writeSyncStep1(syncEncoder, entry.doc);
      docManager.sendMessage(ws, encoding.toUint8Array(syncEncoder));

      // Send existing awareness states if any
      const awarenessStates = entry.awareness.getStates();
      if (awarenessStates.size > 0) {
        const awarenessEncoder = encoding.createEncoder();
        encoding.writeVarUint(awarenessEncoder, docManager.MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(
          awarenessEncoder,
          awarenessProtocol.encodeAwarenessUpdate(
            entry.awareness,
            Array.from(awarenessStates.keys())
          )
        );
        docManager.sendMessage(ws, encoding.toUint8Array(awarenessEncoder));
      }

      for (const buffered of queuedMessages) {
        handleMessage(buffered);
      }
      queuedMessages.length = 0;
    } catch (error) {
      yjsLogger.error(`Error initializing Yjs connection for room ${roomId}`, error);
      ws.close(1011, 'Internal server error');
    }
  });

  httpServer.on('upgrade', async (req, socket, head) => {
    let pathname = '';
    let parsedUrl;

    try {
      parsedUrl = new URL(req.url || '/', 'http://localhost');
      pathname = parsedUrl.pathname;
    } catch {
      return;
    }

    // Only handle /yjs/:roomId upgrades; leave /socket.io and other upgrades untouched
    if (!pathname.startsWith(YJS_PATH_PREFIX)) {
      return;
    }

    const roomId = decodeURIComponent(pathname.slice(YJS_PATH_PREFIX.length).split('/')[0]).trim();
    const token = parsedUrl.searchParams.get('token');

    if (!isAllowedWsOrigin(req.headers.origin)) {
      rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }

    if (!roomId || !token) {
      rejectUpgrade(socket, 401, 'Unauthorized');
      return;
    }

    try {
      const payload = verifyAccessToken(token);
      const user = await User.findById(payload.sub).select('_id').lean();
      if (!user) {
        rejectUpgrade(socket, 401, 'Unauthorized');
        return;
      }

      const room = await Room.findOne({ roomId }).select('members').lean();
      if (!room) {
        rejectUpgrade(socket, 404, 'Not Found');
        return;
      }

      const userId = user._id.toString();
      const member = room.members.find((m) => m.userId.toString() === userId);
      if (!member) {
        rejectUpgrade(socket, 403, 'Forbidden');
        return;
      }

      if (countUserConnections(wss, userId) >= MAX_YJS_CONNS_PER_USER) {
        rejectUpgrade(socket, 429, 'Too Many Connections');
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.userId = userId;
        wss.emit('connection', ws, req, {
          roomId,
          userId,
          role: member.role,
        });
      });
    } catch {
      rejectUpgrade(socket, 401, 'Unauthorized');
    }
  });

  return {
    wss,
    async close() {
      clearInterval(pingInterval);
      await docManager.flushAllDocs();
      await new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
