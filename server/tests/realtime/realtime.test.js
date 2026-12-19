import http from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { io } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/devdynamics_realtime_test';
  process.env.JWT_ACCESS_SECRET = 'realtime-access-secret-123456';
  process.env.JWT_REFRESH_SECRET = 'realtime-refresh-secret-123456';
  process.env.CLIENT_URL = 'http://localhost:5173';
  process.env.E2E_FAKE_LLM = 'true';
});

import app from '../../src/app.js';
import { File } from '../../src/models/File.js';
import { initSocketServer } from '../../src/services/socketServer.js';
import { initYjsServer } from '../../src/services/yjs/yjsServer.js';
import { clearTestDB, connectTestDB, disconnectTestDB } from '../helpers/testDb.js';

describe('Server Realtime Tests (Socket.IO + Yjs)', () => {
  let httpServer;
  let yjsServer;
  let baseUrl;
  let wsBaseUrl;

  beforeAll(async () => {
    await connectTestDB();
    httpServer = http.createServer(app);
    initSocketServer(httpServer);
    yjsServer = initYjsServer(httpServer);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();
    baseUrl = `http://127.0.0.1:${port}`;
    wsBaseUrl = `ws://127.0.0.1:${port}`;
  });

  beforeEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await yjsServer?.close();
    if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
    await disconnectTestDB();
  });

  async function registerUser(name, email) {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name, email, password: 'Password123' });
    return { user: res.body.data.user, token: res.body.data.accessToken };
  }

  async function connectYjs(roomId, token) {
    const ydoc = new Y.Doc();
    const ws = new WebSocket(`${wsBaseUrl}/yjs/${roomId}?token=${token}`);
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });

    ws.on('message', (data) => {
      const dec = decoding.createDecoder(new Uint8Array(data));
      const msgType = decoding.readVarUint(dec);
      if (msgType === 0) {
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, 0);
        syncProtocol.readSyncMessage(dec, enc, ydoc, 'remote');
        if (encoding.length(enc) > 1) {
          ws.send(encoding.toUint8Array(enc));
        }
      }
    });

    ydoc.on('update', (update, origin) => {
      if (origin === 'remote') return;
      if (ws.readyState !== WebSocket.OPEN) return;
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, 0);
      syncProtocol.writeUpdate(enc, update);
      ws.send(encoding.toUint8Array(enc));
    });

    await delay(150);
    return { ydoc, ws };
  }

  it('rejects bad socket tokens, deduplicates two tabs in presence, and enforces AI user isolation', async () => {
    const owner = await registerUser('Owner', 'rtowner@test.dev');
    const editor = await registerUser('Editor', 'rteditor@test.dev');

    const badSock = io(baseUrl, { auth: { token: 'invalid.jwt.token' }, transports: ['websocket'] });
    const err = await new Promise((resolve) => badSock.on('connect_error', resolve));
    expect(err.message).toBeTruthy();
    badSock.disconnect();

    const roomRes = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'RT Room', language: 'javascript' });
    const roomId = roomRes.body.data.room.roomId;
    await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${editor.token}`)
      .send({});

    const tab1 = io(baseUrl, { auth: { token: owner.token }, transports: ['websocket'] });
    const tab2 = io(baseUrl, { auth: { token: owner.token }, transports: ['websocket'] });
    const edSock = io(baseUrl, { auth: { token: editor.token }, transports: ['websocket'] });

    await Promise.all([
      new Promise((r) => tab1.on('connect', r)),
      new Promise((r) => tab2.on('connect', r)),
      new Promise((r) => edSock.on('connect', r)),
    ]);

    tab1.emit('room:join', { roomId });
    tab2.emit('room:join', { roomId });
    edSock.emit('room:join', { roomId });
    await delay(200);

    let lastPresence = [];
    tab1.on('presence:update', (p) => (lastPresence = p.onlineUsers));
    tab1.emit('room:join', { roomId });
    await delay(100);
    expect(lastPresence.length).toBeLessThanOrEqual(2);

    // Chat send + ack
    const chatAck = await new Promise((resolve) => {
      tab1.emit(
        'chat:send',
        { roomId, text: 'Hi realtime!', type: 'text', tempId: 't1' },
        resolve
      );
    });
    expect(chatAck.ok).toBe(true);

    // AI events go ONLY to the requesting user (editor should NOT receive owner's ai:token)
    let editorSawAiToken = false;
    edSock.on('ai:token', () => {
      editorSawAiToken = true;
    });

    await new Promise((resolve) => {
      tab1.once('ai:done', resolve);
      tab1.emit('ai:ask', { roomId, question: 'Explain main.js', action: 'ask' });
    });
    expect(editorSawAiToken).toBe(false);

    tab1.disconnect();
    tab2.disconnect();
    edSock.disconnect();
  });

  it('converges Yjs concurrent edits, ignores viewer updates, persists to MongoDB, and closes kicked WS', async () => {
    const owner = await registerUser('YOwner', 'yowner@test.dev');
    const viewer = await registerUser('YViewer', 'yviewer@test.dev');

    const roomRes = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Yjs Room', language: 'javascript' });
    const roomId = roomRes.body.data.room.roomId;

    await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({});
    await request(app)
      .patch(`/api/rooms/${roomId}/members/${viewer.user._id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'viewer' });

    const filesRes = await request(app)
      .get(`/api/rooms/${roomId}/files`)
      .set('Authorization', `Bearer ${owner.token}`);
    const fileId = filesRes.body.data.files[0]._id;

    // Invalid token rejected on WS upgrade
    const badWs = new WebSocket(`${wsBaseUrl}/yjs/${roomId}?token=bad`);
    await new Promise((resolve) => badWs.on('error', resolve));

    // Foreign Origin header rejected on /yjs WS upgrade (F-03)
    const foreignWs = new WebSocket(`${wsBaseUrl}/yjs/${roomId}?token=${owner.token}`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    await new Promise((resolve) => foreignWs.on('error', resolve));

    const c1 = await connectYjs(roomId, owner.token);
    const c2 = await connectYjs(roomId, viewer.token);

    // Owner inserts text -> viewer sees it
    c1.ydoc.getText(`file:${fileId}`).insert(0, '// OWNER_LINE\n');
    await delay(200);
    expect(c2.ydoc.getText(`file:${fileId}`).toString()).toContain('// OWNER_LINE');

    // Viewer tries to forge an update -> server drops it
    c2.ydoc.getText(`file:${fileId}`).insert(0, '// VIEWER_FORGERY\n');
    await delay(200);
    expect(c1.ydoc.getText(`file:${fileId}`).toString()).not.toContain('VIEWER_FORGERY');

    // Kicking viewer closes their Yjs WebSocket
    let viewerClosed = false;
    c2.ws.on('close', () => {
      viewerClosed = true;
    });
    await request(app)
      .delete(`/api/rooms/${roomId}/members/${viewer.user._id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    await delay(150);
    expect(viewerClosed).toBe(true);

    // Disconnecting last owner connection flushes Yjs text to File.content in MongoDB
    c1.ws.close();
    await delay(400);
    const savedFile = await File.findById(fileId).lean();
    expect(savedFile.content).toContain('// OWNER_LINE');
  });
});
