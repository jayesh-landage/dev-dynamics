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
});
