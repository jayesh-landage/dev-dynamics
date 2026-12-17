import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/devdynamics_unit';
  process.env.JWT_ACCESS_SECRET = 'unit-test-access-secret-123456';
  process.env.JWT_REFRESH_SECRET = 'unit-test-refresh-secret-123456';
  process.env.CLIENT_URL = 'https://app.devdynamics.test';
});

import { csrfProtectCookieEndpoint } from '../../src/middleware/csrf.middleware.js';
import { getRefreshCookieOptions } from '../../src/services/token.service.js';

function runCsrf(headers = {}) {
  const normalized = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
  );
  const req = {
    originalUrl: '/api/auth/refresh',
    get: (name) => normalized[name.toLowerCase()],
  };
  return new Promise((resolve) => {
    csrfProtectCookieEndpoint(req, {}, (err) => resolve(err || null));
  });
}

describe('CSRF middleware & refresh cookie options', () => {
  it('accepts exact Origin or Referer match and X-Requested-With fallback when stripped by proxy', async () => {
    expect(await runCsrf({ Origin: 'https://app.devdynamics.test' })).toBeNull();
    expect(await runCsrf({ Referer: 'https://app.devdynamics.test/dashboard' })).toBeNull();
    expect(await runCsrf({ 'X-Requested-With': 'XMLHttpRequest' })).toBeNull();
  });

  it('rejects mismatched Origin/Referer or requests missing all CSRF signals', async () => {
    const badOrigin = await runCsrf({ Origin: 'https://evil.example.com' });
    expect(badOrigin?.statusCode).toBe(403);

    const badSubdomain = await runCsrf({ Origin: 'https://app.devdynamics.test.evil.com' });
    expect(badSubdomain?.statusCode).toBe(403);

    const badReferer = await runCsrf({ Referer: 'https://evil.example.com/phish' });
    expect(badReferer?.statusCode).toBe(403);

    const missingAll = await runCsrf({});
    expect(missingAll?.statusCode).toBe(403);
  });

  it('builds refresh cookie options for rememberMe=true (30d), false (session), and default (7d)', () => {
    const rememberOpts = getRefreshCookieOptions({ rememberMe: true });
    expect(rememberOpts.httpOnly).toBe(true);
    expect(rememberOpts.path).toBe('/api/auth');
    expect(rememberOpts.sameSite).toBe('lax');
    expect(rememberOpts.maxAge).toBe(30 * 24 * 60 * 60 * 1000);
    expect(rememberOpts.domain).toBeUndefined();

    const sessionOpts = getRefreshCookieOptions({ rememberMe: false });
    expect(sessionOpts.maxAge).toBeUndefined();

    const defaultOpts = getRefreshCookieOptions();
    expect(defaultOpts.maxAge).toBe(7 * 24 * 60 * 60 * 1000);
  });
});
