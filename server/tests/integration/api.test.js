import zlib from 'node:zlib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/devdynamics_integration_test';
  process.env.JWT_ACCESS_SECRET = 'integration-access-secret-123456';
  process.env.JWT_REFRESH_SECRET = 'integration-refresh-secret-123456';
  process.env.CLIENT_URL = 'http://localhost:5173';
  process.env.E2E_FAKE_EMBEDDER = 'true';
  process.env.E2E_FAKE_LLM = 'true';
});

import app from '../../src/app.js';
import { AIConversation } from '../../src/models/AIConversation.js';
import { AIMessage } from '../../src/models/AIMessage.js';
import { Message } from '../../src/models/Message.js';
import { clearTestDB, connectTestDB, disconnectTestDB } from '../helpers/testDb.js';

describe('Server REST Integration Tests', () => {
  beforeAll(async () => {
    await connectTestDB();
  });

  beforeEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  async function registerUser(name, email) {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name, email, password: 'Password123' });
    const cookie = res.headers['set-cookie']?.[0]?.split(';')[0] || '';
    return {
      user: res.body.data.user,
      token: res.body.data.accessToken,
      cookie,
    };
  }

  it('handles auth register, duplicate email, refresh rotation, and revoked-token reuse', async () => {
    const alice = await registerUser('Alice', 'alice@test.dev');
    expect(alice.token).toBeTruthy();
    expect(alice.cookie).toContain('refreshToken=');

    const dup = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Alice2', email: 'alice@test.dev', password: 'Password123' });
    expect(dup.status).toBe(409);

    const ref1 = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', alice.cookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(ref1.status).toBe(200);
    const cookie2 = ref1.headers['set-cookie'][0].split(';')[0];

    // Within grace window, one parallel/StrictMode retry returns the same new session
    const graceRetry = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', alice.cookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(graceRetry.status).toBe(200);
    expect(graceRetry.body.data.accessToken).toBe(ref1.body.data.accessToken);

    // Repeating reuse after the single grace retry revokes the session family
    const reuse = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', alice.cookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(reuse.status).toBe(401);

    // The compromised session family is revoked, so cookie2 is also rejected
    const compromised = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookie2)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(compromised.status).toBe(401);

    // Re-login with rememberMe=false -> session cookie (no Max-Age)
    const relogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@test.dev', password: 'Password123', rememberMe: false });
    expect(relogin.status).toBe(200);
    const sessionSetCookie = relogin.headers['set-cookie']?.[0] || '';
    expect(sessionSetCookie).toContain('HttpOnly');
    expect(sessionSetCookie).toContain('Path=/api/auth');
    expect(sessionSetCookie).not.toContain('Max-Age=');
    const freshCookie = sessionSetCookie.split(';')[0];

    const logout = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', freshCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(logout.status).toBe(200);
    const clearedCookie = logout.headers['set-cookie']?.[0] || '';
    expect(clearedCookie).toContain('refreshToken=;');
    expect(clearedCookie).toContain('Path=/api/auth');
    expect(clearedCookie).toContain('HttpOnly');
  });

  it('enforces room roles, files CRUD, ZIP download, chat, snapshots, debug, RAG isolation & IDOR', async () => {
    const owner = await registerUser('Owner', 'owner@test.dev');
    const viewer = await registerUser('Viewer', 'viewer@test.dev');
    const outsider = await registerUser('Outsider', 'outsider@test.dev');

    // Create room
    const roomRes = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Integration Room', language: 'javascript' });
    expect(roomRes.status).toBe(201);
    const roomId = roomRes.body.data.room.roomId;

    // Viewer joins & gets demoted to viewer
    await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({});

    const roleRes = await request(app)
      .patch(`/api/rooms/${roomId}/members/${viewer.user._id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'viewer' });
    expect(roleRes.status).toBe(200);

    // Non-owner cannot delete room or change roles
    const nonOwnerDel = await request(app)
      .delete(`/api/rooms/${roomId}`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(nonOwnerDel.status).toBe(403);

    // Files CRUD + viewer 403 + ZIP download
    const createFile = await request(app)
      .post(`/api/rooms/${roomId}/files`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'utils.js', type: 'file' });
    expect(createFile.status).toBe(201);
    const fileId = createFile.body.data.item._id;

    const viewerCreate = await request(app)
      .post(`/api/rooms/${roomId}/files`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ name: 'hack.js', type: 'file' });
    expect(viewerCreate.status).toBe(403);

    const viewerPatch = await request(app)
      .patch(`/api/rooms/${roomId}/files/${fileId}`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ name: 'renamed.js' });
    expect(viewerPatch.status).toBe(403);

    const zipRes = await request(app)
      .get(`/api/rooms/${roomId}/files/download`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(zipRes.status).toBe(200);
    expect(zipRes.headers['content-type']).toContain('application/zip');

    // Run results + IDOR on private run + viewer 403
    const privRun = await request(app)
      .post(`/api/rooms/${roomId}/runs`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fileId,
        language: 'javascript',
        status: 'completed',
        stdout: 'secret output',
        shared: false,
      });
    expect(privRun.status).toBe(201);
    const runId = privRun.body.data.run._id;

    const viewerGetPrivRun = await request(app)
      .get(`/api/rooms/${roomId}/runs/${runId}`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(viewerGetPrivRun.status).toBe(403);

    const viewerPostRun = await request(app)
      .post(`/api/rooms/${roomId}/runs`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ fileId, language: 'javascript', status: 'completed' });
    expect(viewerPostRun.status).toBe(403);

    // Snapshots create, list, restore, viewer 403
    const snapRes = await request(app)
      .post(`/api/rooms/${roomId}/snapshots`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ label: 'Snap 1' });
    expect(snapRes.status).toBe(201);
    const snapId = snapRes.body.data.snapshot._id;

    const viewerSnap = await request(app)
      .post(`/api/rooms/${roomId}/snapshots`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ label: 'Nope' });
    expect(viewerSnap.status).toBe(403);

    const restoreRes = await request(app)
      .post(`/api/rooms/${roomId}/snapshots/${snapId}/restore`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ mode: 'replace' });
    expect(restoreRes.status).toBe(200);

    // Debug session REST (gzip upload, 409 conflict, viewer 403)
    const traceGz = zlib.gzipSync(
      Buffer.from(
        JSON.stringify({
          version: 1,
          language: 'javascript',
          entryFileId: fileId,
          files: [{ fileId, path: 'utils.js', hash: 'h1' }],
          steps: [{ f: 0, l: 1, ev: 'line', fn: '<module>', st: [{ fn: '<module>', f: 0, l: 1, vars: [] }], o: [0, 0] }],
          stdout: '',
          stderr: '',
          status: 'completed',
          truncated: false,
          durationMs: 1,
          recorder: { name: 'js', version: '1.0.0' },
        })
      )
    );

    const dbg1 = await request(app)
      .post(`/api/rooms/${roomId}/debug/sessions`)
      .set('Authorization', `Bearer ${owner.token}`)
      .set('Content-Type', 'application/octet-stream')
      .send(traceGz);
    expect(dbg1.status).toBe(201);

    const editor2 = await registerUser('Editor2', 'editor2@test.dev');
    await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${editor2.token}`)
      .send({});

    const dbgConflict = await request(app)
      .post(`/api/rooms/${roomId}/debug/sessions`)
      .set('Authorization', `Bearer ${editor2.token}`)
      .set('Content-Type', 'application/octet-stream')
      .send(traceGz);
    expect(dbgConflict.status).toBe(409);

    const dbgViewer = await request(app)
      .post(`/api/rooms/${roomId}/debug/sessions`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .set('Content-Type', 'application/octet-stream')
      .send(traceGz);
    expect(dbgViewer.status).toBe(403);

    // AI IDOR: viewer cannot read owner's AI conversation
    const conv = await AIConversation.create({
      roomId,
      userId: owner.user._id,
      title: 'Private AI thread',
    });
    await AIMessage.create({
      conversationId: conv._id,
      roomId,
      userId: owner.user._id,
      role: 'user',
      content: 'Secret question',
      status: 'complete',
    });

    const viewerReadAI = await request(app)
      .get(`/api/rooms/${roomId}/ai/conversations/${conv._id}/messages`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(viewerReadAI.status).toBe(404);

    // Outsider IDOR on chat & RAG
    await Message.create({ roomId, userId: owner.user._id, type: 'text', text: 'Private room chat' });
    const outsiderChat = await request(app)
      .get(`/api/rooms/${roomId}/messages`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderChat.status).toBe(403);

    const outsiderRag = await request(app)
      .post(`/api/rooms/${roomId}/ai/search`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ query: 'utils' });
    expect(outsiderRag.status).toBe(403);

    // Kick viewer
    const kickRes = await request(app)
      .delete(`/api/rooms/${roomId}/members/${viewer.user._id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(kickRes.status).toBe(200);
  });
});
