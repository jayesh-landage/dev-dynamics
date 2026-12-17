import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  api,
  performRefreshWithRetry,
  resetRefreshState,
} from '../services/api.js';
import { decodeJwtExpMs, useAuthStore } from '../store/authStore.js';

function makeJwtWithExp(expSeconds) {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(JSON.stringify({ sub: 'u1', exp: expSeconds }));
  return `${header}.${payload}.sig`;
}

describe('Client session hardening', () => {
  beforeEach(() => {
    resetRefreshState();
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('decodes JWT exp timestamp in ms', () => {
    const expSec = Math.floor(Date.now() / 1000) + 900;
    const token = makeJwtWithExp(expSec);
    expect(decodeJwtExpMs(token)).toBe(expSec * 1000);
    expect(decodeJwtExpMs('not-a-jwt')).toBeNull();
  });

  it('shares a single-flight refresh across concurrent callers and retries on 502 cold start', async () => {
    const freshToken = makeJwtWithExp(Math.floor(Date.now() / 1000) + 900);
    let attempts = 0;
    const postSpy = vi.spyOn(api, 'post').mockImplementation(async (url) => {
      expect(url).toBe('/auth/refresh');
      attempts += 1;
      if (attempts === 1) {
        const err = new Error('Bad Gateway');
        err.response = { status: 502 };
        throw err;
      }
      return { data: { data: { accessToken: freshToken, user: { _id: 'u1', name: 'Ada' } } } };
    });

    const [r1, r2] = await Promise.all([
      performRefreshWithRetry({ retryDelaysMs: [1, 1, 1] }),
      performRefreshWithRetry({ retryDelaysMs: [1, 1, 1] }),
    ]);

    expect(postSpy).toHaveBeenCalledTimes(2); // 1st failed 502, 2nd succeeded; shared by both callers
    expect(r1.accessToken).toBe(freshToken);
    expect(r2.accessToken).toBe(freshToken);
  });

  it('logs out on real 401 from /auth/refresh and leaves restoreSession unauthenticated without redirect loop', async () => {
    const err = new Error('Unauthorized');
    err.response = { status: 401 };
    vi.spyOn(api, 'post').mockRejectedValue(err);

    await useAuthStore.getState().restoreSession();
    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.isLoading).toBe(false);
    expect(state.accessToken).toBeNull();
  });

  it('schedules proactive refresh before access token expiry using fake timers', async () => {
    vi.useFakeTimers();
    const nowSec = Math.floor(Date.now() / 1000);
    const shortToken = makeJwtWithExp(nowSec + 60);
    const renewedToken = makeJwtWithExp(nowSec + 900);

    const postSpy = vi.spyOn(api, 'post').mockImplementation(async (url) => {
      if (url === '/auth/login') {
        return { data: { data: { accessToken: shortToken, user: { _id: 'u1', name: 'Ada' } } } };
      }
      if (url === '/auth/refresh') {
        return { data: { data: { accessToken: renewedToken, user: { _id: 'u1', name: 'Ada' } } } };
      }
      throw new Error(`Unexpected url ${url}`);
    });

    await useAuthStore.getState().login({ email: 'a@b.com', password: 'Password1' });
    expect(useAuthStore.getState().accessToken).toBe(shortToken);

    // Advance 50s (past the 45s proactive refresh mark for a 60s token)
    await vi.advanceTimersByTimeAsync(50_000);
    expect(postSpy).toHaveBeenCalledWith('/auth/refresh');
    expect(useAuthStore.getState().accessToken).toBe(renewedToken);
  });
});
