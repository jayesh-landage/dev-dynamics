import { beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/devdynamics_unit';
  process.env.JWT_ACCESS_SECRET = 'unit-test-access-secret-123456';
  process.env.JWT_REFRESH_SECRET = 'unit-test-refresh-secret-123456';
});

const createdRuns = [];
const mockEmit = vi.fn();

vi.mock('../models/File.js', () => ({
  File: {
    findOne: vi.fn(() => ({
      select: () => ({
        lean: async () => ({ path: 'main.js' }),
      }),
    })),
  },
}));

vi.mock('../models/Run.js', () => ({
  Run: {
    create: vi.fn(async (doc) => {
      const saved = {
        ...doc,
        _id: new mongoose.Types.ObjectId(),
        createdAt: new Date(),
        populate: async () => saved,
      };
      createdRuns.push(saved);
      return saved;
    }),
    find: vi.fn(() => ({
      sort: () => ({
        skip: () => ({
          select: () => ({
            lean: async () => [],
          }),
        }),
      }),
    })),
    deleteMany: vi.fn(async () => ({})),
  },
}));

vi.mock('./activity.service.js', () => ({
  logActivity: vi.fn(async () => {}),
}));

vi.mock('./socketServer.js', () => ({
  getIO: () => ({
    to: () => ({
      emit: mockEmit,
      except: () => ({ emit: mockEmit }),
    }),
  }),
  getRoomChannel: (roomId) => `room:${roomId}`,
}));

import { recordRunSchema } from '../validators/run.validator.js';
import { recordBrowserRun, resetRunRateLimitsForTest } from './run.service.js';

describe('browser run recording & validation', () => {
  const room = { roomId: 'room123' };
  const user = { _id: new mongoose.Types.ObjectId(), name: 'Ada', color: '#6366f1' };
  const fileId = new mongoose.Types.ObjectId().toString();

  beforeEach(() => {
    createdRuns.length = 0;
    mockEmit.mockReset();
    resetRunRateLimitsForTest();
  });

  it('rejects invalid statuses and unsupported languages via Zod', () => {
    const badStatus = recordRunSchema.safeParse({
      params: { roomId: 'room123' },
      body: { fileId, language: 'javascript', status: 'queued' },
    });
    expect(badStatus.success).toBe(false);

    const badLang = recordRunSchema.safeParse({
      params: { roomId: 'room123' },
      body: { fileId, language: 'cpp', status: 'completed' },
    });
    expect(badLang.success).toBe(false);
  });

  it('truncates oversized stdout/stderr to 64 KB and preserves HTML as plain text', async () => {
    const hugeOut = 'A'.repeat(70000);
    const htmlErr = '<script>alert("xss")</script>';

    const run = await recordBrowserRun(room, user, {
      fileId,
      language: 'javascript',
      status: 'failed',
      stdout: hugeOut,
      stderr: htmlErr,
      shared: true,
      exitCode: 1,
      timeMs: 42,
    });

    expect(run.source).toBe('browser');
    expect(run.truncated).toBe(true);
    expect(Buffer.byteLength(run.stdout, 'utf8')).toBeLessThanOrEqual(65536);
    expect(run.stderr).toBe('<script>alert("xss")</script>');
  });

  it('enforces the 10 runs/minute per-user rate limit', async () => {
    for (let i = 0; i < 10; i++) {
      await recordBrowserRun(room, user, {
        fileId,
        language: 'javascript',
        status: 'completed',
        stdout: 'ok\n',
      });
    }

    await expect(
      recordBrowserRun(room, user, {
        fileId,
        language: 'javascript',
        status: 'completed',
        stdout: 'ok\n',
      })
    ).rejects.toMatchObject({ statusCode: 429 });
  });
});
