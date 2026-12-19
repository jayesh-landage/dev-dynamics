import { describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/devdynamics_unit';
  process.env.JWT_ACCESS_SECRET = 'unit-test-access-secret-123456';
  process.env.JWT_REFRESH_SECRET = 'unit-test-refresh-secret-123456';
});

const ownerId = new mongoose.Types.ObjectId();
const editorId = new mongoose.Types.ObjectId();
const viewerId = new mongoose.Types.ObjectId();
const outsiderId = new mongoose.Types.ObjectId();

vi.mock('../../src/models/Room.js', () => ({
  Room: {
    findOne: vi.fn(() => ({
      select: async () => ({
        roomId: 'room1234',
        name: 'Test Room',
        language: 'javascript',
        isPrivate: false,
        passwordHash: null,
        members: [
          { userId: ownerId, role: 'owner' },
          { userId: editorId, role: 'editor' },
          { userId: viewerId, role: 'viewer' },
        ],
      }),
    })),
  },
}));

import { requireRoomMember, requireRoomRole } from '../../src/middleware/room.middleware.js';
import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../../src/services/token.service.js';
import { registerSchema } from '../../src/validators/auth.validator.js';

function runMiddleware(mw, req) {
  return new Promise((resolve) => {
    mw(req, {}, (err) => resolve(err || null));
  });
}

describe('auth validators, tokens & room permissions', () => {
  it('enforces password complexity in registerSchema', () => {
    expect(
      registerSchema.safeParse({ body: { name: 'Ada', email: 'a@b.com', password: 'short' } })
        .success
    ).toBe(false);
    expect(
      registerSchema.safeParse({ body: { name: 'Ada', email: 'a@b.com', password: 'onlyletters' } })
        .success
    ).toBe(false);
    expect(
      registerSchema.safeParse({ body: { name: 'Ada', email: 'a@b.com', password: '12345678' } })
        .success
    ).toBe(false);
    expect(
      registerSchema.safeParse({ body: { name: 'Ada', email: 'a@b.com', password: 'Password1' } })
        .success
    ).toBe(true);
  });

  it('signs, verifies, and hashes access & refresh tokens with distinct secrets', () => {
    const access = generateAccessToken('user1');
    const refresh1 = generateRefreshToken('user1');
    const refresh2 = generateRefreshToken('user1');

    expect(verifyAccessToken(access).sub).toBe('user1');
    expect(verifyRefreshToken(refresh1).sub).toBe('user1');
    expect(() => verifyAccessToken(refresh1)).toThrow();
    expect(() => verifyRefreshToken(access)).toThrow();
    expect(hashToken(refresh1)).not.toBe(hashToken(refresh2));
  });

  it('enforces requireRoomMember and requireRoomRole for owner/editor/viewer/outsider', async () => {
    const outsiderReq = { params: { roomId: 'room1234' }, user: { _id: outsiderId } };
    const outsiderErr = await runMiddleware(requireRoomMember, outsiderReq);
    expect(outsiderErr?.statusCode).toBe(403);

    const viewerReq = { params: { roomId: 'room1234' }, user: { _id: viewerId } };
    expect(await runMiddleware(requireRoomMember, viewerReq)).toBeNull();
    expect(viewerReq.roomRole).toBe('viewer');

    const roleMw = requireRoomRole('owner', 'editor');
    expect((await runMiddleware(roleMw, viewerReq))?.statusCode).toBe(403);

    const editorReq = { params: { roomId: 'room1234' }, user: { _id: editorId } };
    expect(await runMiddleware(requireRoomMember, editorReq)).toBeNull();
    expect(await runMiddleware(roleMw, editorReq)).toBeNull();

    const ownerOnlyMw = requireRoomRole('owner');
    expect((await runMiddleware(ownerOnlyMw, editorReq))?.statusCode).toBe(403);

    const ownerReq = { params: { roomId: 'room1234' }, user: { _id: ownerId } };
    expect(await runMiddleware(requireRoomMember, ownerReq)).toBeNull();
    expect(await runMiddleware(ownerOnlyMw, ownerReq)).toBeNull();
  });

  it('verifies existing $2b$12$ bcrypt hashes with bcryptjs', async () => {
    const hash = await bcrypt.hash('Password123', 12);
    expect(hash.startsWith('$2b$12$') || hash.startsWith('$2a$12$')).toBe(true);
    const compat2bHash = hash.replace(/^\$2[ay]\$/, '$2b$');
    expect(await bcrypt.compare('Password123', compat2bHash)).toBe(true);
    expect(await bcrypt.compare('WrongPass123', compat2bHash)).toBe(false);
  });
});
