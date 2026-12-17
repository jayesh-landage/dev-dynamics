import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/devdynamics_unit';
  process.env.JWT_ACCESS_SECRET = 'unit-test-access-secret-123456';
  process.env.JWT_REFRESH_SECRET = 'unit-test-refresh-secret-123456';
});

import { sanitizeNoSql } from '../../src/middleware/sanitize.middleware.js';
import { detectLanguageFromName } from '../../src/services/file.service.js';
import { createFileSchema } from '../../src/validators/file.validator.js';
import { sanitizeMessageText } from '../../src/validators/message.validator.js';

describe('file validators, language detection & sanitizers', () => {
  it('rejects invalid file/folder names (slashes, .., .git, leading/trailing spaces)', () => {
    for (const badName of ['a/b.js', 'a\\b.js', '..', '.git', ' leading.js', 'trailing.js ']) {
      const res = createFileSchema.safeParse({
        params: { roomId: 'room1' },
        body: { name: badName, type: 'file' },
      });
      expect(res.success).toBe(false);
    }

    const ok = createFileSchema.safeParse({
      params: { roomId: 'room1' },
      body: { name: 'helpers.py', type: 'file' },
    });
    expect(ok.success).toBe(true);
  });

  it('detects language from file extensions', () => {
    expect(detectLanguageFromName('app.py')).toBe('python');
    expect(detectLanguageFromName('Main.java')).toBe('java');
    expect(detectLanguageFromName('lib.rs')).toBe('rust');
    expect(detectLanguageFromName('unknown.xyz', 'javascript')).toBe('javascript');
  });

  it('rejects MongoDB $ and . operator keys in sanitizeNoSql', () => {
    const nextBad = vi.fn();
    sanitizeNoSql({ body: { email: { $ne: null } }, query: {}, params: {} }, {}, nextBad);
    expect(nextBad.mock.calls[0][0]?.statusCode).toBe(400);

    const nextDot = vi.fn();
    sanitizeNoSql({ body: { 'a.b': 1 }, query: {}, params: {} }, {}, nextDot);
    expect(nextDot.mock.calls[0][0]?.statusCode).toBe(400);

    const nextClean = vi.fn();
    sanitizeNoSql({ body: { email: 'ada@example.com' }, query: {}, params: {} }, {}, nextClean);
    expect(nextClean).toHaveBeenCalledWith();
  });

  it('strips control characters in chat sanitizeMessageText while keeping normal text/newlines', () => {
    const cleaned = sanitizeMessageText('  Hello\x00\x07\nWorld  ');
    expect(cleaned).toBe('Hello\nWorld');
  });
});
