import http from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import mongoose from 'mongoose';
import { io } from 'socket.io-client';
import WebSocket from 'ws';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import app from '../src/app.js';
import { connectDB } from '../src/config/db.js';
import { File } from '../src/models/File.js';
import { Room } from '../src/models/Room.js';
import { User } from '../src/models/User.js';
import { createRoom } from '../src/services/room.service.js';
import { initSocketServer } from '../src/services/socketServer.js';
import { generateAccessToken } from '../src/services/token.service.js';
import { initYjsServer } from '../src/services/yjs/yjsServer.js';

const NUM_USERS = Number(process.env.LOAD_USERS || 20);
const NUM_ROOMS = Number(process.env.LOAD_ROOMS || 5);
const DURATION_MS = Number(process.env.LOAD_DURATION_MS || 15000);

function percentile(arr, p) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function main() {
  await connectDB();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);
  const yjsServer = initYjsServer(httpServer);
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBaseUrl = `ws://127.0.0.1:${port}`;

  const memStartMb = Number((process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2));
  const createdUserIds = [];
  const createdRoomIds = [];
  const clients = [];

  try {
    // Seed users and rooms
    const users = [];
    for (let i = 0; i < NUM_USERS; i++) {
      const user = await User.create({
        name: `LoadUser_${i}`,
        email: `load_${Date.now()}_${i}@example.com`,
        passwordHash: 'hashed_placeholder_123',
        color: '#6366f1',
      });
      createdUserIds.push(user._id);
      users.push({ user, token: generateAccessToken(user._id.toString()) });
    }

    const rooms = [];
    for (let r = 0; r < NUM_ROOMS; r++) {
      const owner = users[r % users.length].user;
      const room = await createRoom(owner, {
        name: `LoadRoom_${r}`,
        language: 'javascript',
      });
      createdRoomIds.push(room.roomId);
      const files = await File.find({ roomId: room.roomId, type: 'file' }).lean();
      rooms.push({ roomId: room.roomId, fileId: files[0]._id.toString() });
    }

    // Add each user as editor to their assigned room
    for (let i = 0; i < users.length; i++) {
      const targetRoom = rooms[i % rooms.length];
      await Room.updateOne(
        { roomId: targetRoom.roomId, 'members.userId': { $ne: users[i].user._id } },
        { $push: { members: { userId: users[i].user._id, role: 'editor' } } }
      );
    }

    // Connect Socket.IO + Yjs clients
    let connectedCount = 0;
    const latencies = [];
    const pendingMarkers = new Map();

    for (let i = 0; i < users.length; i++) {
      const { token } = users[i];
      const { roomId, fileId } = rooms[i % rooms.length];

      const sock = io(baseUrl, { auth: { token }, transports: ['websocket'] });
      await new Promise((res) => sock.on('connect', res));
      sock.emit('room:join', { roomId });
      await new Promise((res) => sock.on('room:joined', res));

      const ydoc = new Y.Doc();
      const ws = new WebSocket(`${wsBaseUrl}/yjs/${roomId}?token=${token}`);
      await new Promise((res, rej) => {
        ws.once('open', res);
        ws.once('error', rej);
      });

      ws.on('message', (data) => {
        const dec = decoding.createDecoder(new Uint8Array(data));
        const msgType = decoding.readVarUint(dec);
        if (msgType === 0) {
          const enc = encoding.createEncoder();
          encoding.writeVarUint(enc, 0);
          syncProtocol.readSyncMessage(dec, enc, ydoc, 'remote');
          if (encoding.length(enc) > 1) ws.send(encoding.toUint8Array(enc));

          const text = ydoc.getText(`file:${fileId}`).toString();
          for (const [marker, sentAt] of pendingMarkers.entries()) {
            if (text.includes(marker)) {
              latencies.push(Date.now() - sentAt);
              pendingMarkers.delete(marker);
            }
          }
        }
      });

      ydoc.on('update', (update, origin) => {
        if (origin === 'remote' || ws.readyState !== WebSocket.OPEN) return;
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, 0);
        syncProtocol.writeUpdate(enc, update);
        ws.send(encoding.toUint8Array(enc));
      });

      connectedCount += 1;
      clients.push({ sock, ws, ydoc, roomId, fileId, idx: i });
    }

    // Run concurrent edits + chat messages
    const endAt = Date.now() + DURATION_MS;
    let editsSent = 0;
    let chatSent = 0;

    while (Date.now() < endAt) {
      const c = clients[Math.floor(Math.random() * clients.length)];
      const marker = `//u${c.idx}_${editsSent}\n`;
      pendingMarkers.set(marker.trim(), Date.now());
      c.ydoc.getText(`file:${c.fileId}`).insert(0, marker);
      editsSent += 1;

      if (editsSent % 4 === 0) {
        c.sock.emit('chat:send', {
          roomId: c.roomId,
          text: `msg_${chatSent++}`,
          type: 'text',
          tempId: `lt_${chatSent}`,
        });
      }
      await delay(80);
    }

    // Allow final Yjs sync to settle
    await delay(1000);

    // Check convergence per room
    let convergedRooms = 0;
    for (const r of rooms) {
      const texts = clients
        .filter((c) => c.roomId === r.roomId)
        .map((c) => c.ydoc.getText(`file:${r.fileId}`).toString());
      if (texts.length > 0 && texts.every((t) => t === texts[0])) {
        convergedRooms += 1;
      }
    }

    const memEndMb = Number((process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2));
    console.log(
      JSON.stringify(
        {
          users: NUM_USERS,
          rooms: NUM_ROOMS,
          durationMs: DURATION_MS,
          connectSuccessRate: `${((connectedCount / NUM_USERS) * 100).toFixed(1)}%`,
          editsSent,
          chatSent,
          p50LatencyMs: percentile(latencies, 50),
          p95LatencyMs: percentile(latencies, 95),
          convergedRooms: `${convergedRooms}/${NUM_ROOMS}`,
          heapStartMb: memStartMb,
          heapEndMb: memEndMb,
        },
        null,
        2
      )
    );

    if (convergedRooms !== NUM_ROOMS) {
      process.exitCode = 1;
    }
  } finally {
    for (const c of clients) {
      c.ws.close();
      c.sock.disconnect();
    }
    await Room.deleteMany({ roomId: { $in: createdRoomIds } }).catch(() => {});
    await File.deleteMany({ roomId: { $in: createdRoomIds } }).catch(() => {});
    await User.deleteMany({ _id: { $in: createdUserIds } }).catch(() => {});
    await yjsServer.close();
    await new Promise((res) => httpServer.close(res));
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
