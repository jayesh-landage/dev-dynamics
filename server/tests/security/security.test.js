import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/devdynamics_security_test';
  process.env.JWT_ACCESS_SECRET = 'security-access-secret-123456';
  process.env.JWT_REFRESH_SECRET = 'security-refresh-secret-123456';
  process.env.CLIENT_URL = 'https://app.devdynamics.test';
});

import app from '../../src/app.js';
import { clearTestDB, connectTestDB, disconnectTestDB } from '../helpers/testDb.js';

describe('Server Security Tests', () => {
  beforeAll(async () => {
    await connectTestDB();
  });

  beforeEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  it('rejects unauthenticated access to protected endpoints with 401', async () => {
    const protectedEndpoints = [
      ['get', '/api/auth/me'],
      ['get', '/api/rooms'],
      ['post', '/api/rooms'],
      ['get', '/api/rooms/abc12345'],
      ['get', '/api/rooms/abc12345/files'],
      ['get', '/api/rooms/abc12345/messages'],
      ['get', '/api/rooms/abc12345/runs'],
      ['post', '/api/rooms/abc12345/runs'],
      ['get', '/api/rooms/abc12345/snapshots'],
      ['get', '/api/rooms/abc12345/activity'],
      ['get', '/api/rooms/abc12345/ai/conversations'],
      ['get', '/api/rooms/abc12345/debug/session'],
      ['patch', '/api/users/me'],
    ];

    for (const [method, url] of protectedEndpoints) {
      const res = await request(app)[method](url);
      expect(res.status, `${method.toUpperCase()} ${url} should return 401`).toBe(401);
    }
  });

  it('prevents mass assignment, NoSQL injection, oversized bodies, and secret leaks', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Sec User',
      email: 'sec@test.dev',
      password: 'Password123',
      role: 'admin',
      passwordHash: 'forged_hash',
      refreshTokens: ['forged'],
    });
    expect(reg.status).toBe(201);
    const bodyText = JSON.stringify(reg.body);
    expect(bodyText).not.toContain('passwordHash');
    expect(bodyText).not.toContain('refreshTokens');
    expect(reg.body.data.user.role).toBeUndefined();

    // Cookie flags
    const setCookie = reg.headers['set-cookie']?.[0] || '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');

    // NoSQL injection rejected
    const nosql = await request(app)
      .post('/api/auth/login')
      .send({ email: { $ne: null }, password: 'Password123' });
    expect(nosql.status).toBe(400);

    // Oversized body (> 1mb) rejected with 413
    const huge = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'x'.repeat(1_200_000) });
    expect(huge.status).toBe(413);
  });

  it('rejects foreign origin on CSRF-protected cookie endpoints', async () => {
    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Origin', 'https://evil.example.com')
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(403);
  });

  it('blocks prototype pollution keys, pins JWT issuer/audience/alg, revokes sessions on password change, enforces viewer edit-status 403, and requires password on account delete', async () => {
    // 1. Prototype pollution keys rejected (F-05)
    const protoRes = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":"a@b.com","password":"Password123","__proto__":{"polluted":true}}');
    expect(protoRes.status).toBe(400);

    const ctorRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'Password123', constructor: { prototype: {} } });
    expect(ctorRes.status).toBe(400);

    // 2. Register owner & viewer
    const ownerReg = await request(app).post('/api/auth/register').send({
      name: 'Owner Sec',
      email: 'ownersec@test.dev',
      password: 'Password123',
    });
    expect(ownerReg.status).toBe(201);
    const ownerToken = ownerReg.body.data.accessToken;
    const ownerCookie = ownerReg.headers['set-cookie'][0].split(';')[0];

    const viewerReg = await request(app).post('/api/auth/register').send({
      name: 'Viewer Sec',
      email: 'viewersec@test.dev',
      password: 'Password123',
    });
    const viewerToken = viewerReg.body.data.accessToken;
    const viewerId = viewerReg.body.data.user._id;

    // 3. Old JWT without iss/aud or alg=none is rejected with 401 (F-04)
    const legacyToken = jwt.sign({}, process.env.JWT_ACCESS_SECRET, {
      subject: viewerId,
      expiresIn: '15m',
    });
    const legacyRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${legacyToken}`);
    expect(legacyRes.status).toBe(401);

    // 4. Viewer cannot mutate AI edit status (F-02)
    const roomRes = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Sec Audit Room', language: 'javascript' });
    const roomId = roomRes.body.data.room.roomId;

    await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({});
    await request(app)
      .patch(`/api/rooms/${roomId}/members/${viewerId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ role: 'viewer' });

    const viewerEditRes = await request(app)
      .post(`/api/rooms/${roomId}/ai/edits/fake-edit-id/status`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ status: 'applied' });
    expect(viewerEditRes.status).toBe(403);

    // 5. Password change revokes existing refreshSessions (F-01)
    const pwdChange = await request(app)
      .post('/api/users/me/password')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ currentPassword: 'Password123', newPassword: 'NewPassword456' });
    expect(pwdChange.status).toBe(200);

    const staleRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', ownerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(staleRefresh.status).toBe(401);

    // 6. Account deletion requires correct password (F-07)
    const badDelete = await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'ownersec@test.dev', password: 'WrongPassword1' });
    expect(badDelete.status).toBe(401);

    const okDelete = await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'ownersec@test.dev', password: 'NewPassword456' });
    expect(okDelete.status).toBe(200);
  });
});
