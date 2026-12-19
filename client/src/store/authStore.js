import { create } from 'zustand';
import {
  performRefreshWithRetry,
  registerAuthHandlers,
  showDeduplicatedErrorToast,
} from '../services/api.js';
import { authService } from '../services/auth.service.js';
import { userService } from '../services/user.service.js';

const AUTH_CHANNEL_NAME = 'devdynamics-auth';
const AUTH_STORAGE_EVENT_KEY = 'devdynamics_auth_event';
const REFRESH_LOCK_KEY = 'devdynamics_refresh_lock';
const TAB_ID =
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;

let restorePromise = null;
let proactiveTimer = null;
let authChannel = null;
let wasHiddenAt = null;

/**
 * Decodes the `exp` timestamp (in ms) from a JWT without verifying signature.
 * @param {string|null} token
 * @returns {number|null}
 */
export function decodeJwtExpMs(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function clearProactiveTimer() {
  if (proactiveTimer) {
    clearTimeout(proactiveTimer);
    proactiveTimer = null;
  }
}

function broadcastAuthEvent(payload) {
  const message = { ...payload, sender: TAB_ID, ts: Date.now() };
  try {
    if (authChannel) {
      authChannel.postMessage(message);
    }
  } catch {
    // Ignore BroadcastChannel failures
  }
  try {
    localStorage.setItem(AUTH_STORAGE_EVENT_KEY, JSON.stringify(message));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function tryAcquireRefreshLock() {
  try {
    const now = Date.now();
    const raw = localStorage.getItem(REFRESH_LOCK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.sender !== TAB_ID && parsed.expiresAt > now) {
        return false;
      }
    }
    localStorage.setItem(
      REFRESH_LOCK_KEY,
      JSON.stringify({ sender: TAB_ID, expiresAt: now + 4000 })
    );
    return true;
  } catch {
    return true;
  }
}

function releaseRefreshLock() {
  try {
    const raw = localStorage.getItem(REFRESH_LOCK_KEY);
    if (raw && JSON.parse(raw).sender === TAB_ID) {
      localStorage.removeItem(REFRESH_LOCK_KEY);
    }
  } catch {
    // Ignore
  }
}

function scheduleProactiveRefresh(accessToken) {
  clearProactiveTimer();
  const expMs = decodeJwtExpMs(accessToken);
  if (!expMs) return;

  const remainingMs = expMs - Date.now();
  if (remainingMs <= 0) return;

  // Refresh ~60s before expiry for normal 15m tokens, or ~25% before expiry for short TTLs (e.g. 60s)
  const leadMs = Math.min(60_000, Math.max(5_000, Math.floor(remainingMs * 0.25)));
  const delayMs = Math.max(1000, remainingMs - leadMs);

  proactiveTimer = setTimeout(() => {
    const state = useAuthStore.getState();
    if (state.isAuthenticated) {
      state.refreshSession({ silent: true });
    }
  }, delayMs);
}

export const useAuthStore = create((set, get) => ({
  user: null,
  accessToken: null,
  isAuthenticated: false,
  isLoading: true,

  setUser: (user) => {
    set({ user });
  },

  deleteAccount: async (email, password) => {
    await userService.deleteAccount(email, password);
    clearProactiveTimer();
    broadcastAuthEvent({ type: 'LOGOUT' });
    set({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
    });
  },

  register: async (credentials) => {
    const { user, accessToken } = await authService.register(credentials);
    set({
      user,
      accessToken,
      isAuthenticated: true,
      isLoading: false,
    });
    scheduleProactiveRefresh(accessToken);
    broadcastAuthEvent({ type: 'TOKEN_REFRESHED', accessToken, user });
    return user;
  },

  login: async (credentials) => {
    const { user, accessToken } = await authService.login(credentials);
    set({
      user,
      accessToken,
      isAuthenticated: true,
      isLoading: false,
    });
    scheduleProactiveRefresh(accessToken);
    broadcastAuthEvent({ type: 'TOKEN_REFRESHED', accessToken, user });
    return user;
  },

  logout: async () => {
    clearProactiveTimer();
    try {
      await authService.logout();
    } finally {
      set({
        user: null,
        accessToken: null,
        isAuthenticated: false,
        isLoading: false,
      });
      broadcastAuthEvent({ type: 'LOGOUT' });
    }
  },

  refreshSession: async ({ silent = false } = {}) => {
    if (!tryAcquireRefreshLock()) {
      // Another tab is actively refreshing; wait briefly for its broadcast
      await new Promise((resolve) => setTimeout(resolve, 600));
      return get().accessToken;
    }

    try {
      const { accessToken, user } = await performRefreshWithRetry({
        silentOnAuthError: false,
      });
      set((state) => ({
        accessToken,
        user: user || state.user,
        isAuthenticated: true,
      }));
      scheduleProactiveRefresh(accessToken);
      broadcastAuthEvent({ type: 'TOKEN_REFRESHED', accessToken, user });
      return accessToken;
    } catch (error) {
      const status = error?.response?.status;
      if (status === 401 || status === 403) {
        clearProactiveTimer();
        set({
          user: null,
          accessToken: null,
          isAuthenticated: false,
          isLoading: false,
        });
        broadcastAuthEvent({ type: 'LOGOUT' });
        if (!silent) {
          showDeduplicatedErrorToast('Your session expired. Please log in again.');
          if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
            window.location.replace('/login');
          }
        }
      }
      return null;
    } finally {
      releaseRefreshLock();
    }
  },

  restoreSession: async () => {
    if (restorePromise) {
      return restorePromise;
    }

    restorePromise = (async () => {
      set({ isLoading: true });
      try {
        const { accessToken, user: refreshUser } = await performRefreshWithRetry({
          silentOnAuthError: true,
        });
        set({ accessToken });

        const meData = refreshUser ? { user: refreshUser } : await authService.getMe();
        set({
          user: meData.user,
          accessToken,
          isAuthenticated: true,
          isLoading: false,
        });
        scheduleProactiveRefresh(accessToken);
        broadcastAuthEvent({ type: 'TOKEN_REFRESHED', accessToken, user: meData.user });
      } catch {
        clearProactiveTimer();
        set({
          user: null,
          accessToken: null,
          isAuthenticated: false,
          isLoading: false,
        });
      } finally {
        restorePromise = null;
      }
    })();

    return restorePromise;
  },
}));

registerAuthHandlers({
  getAccessToken: () => useAuthStore.getState().accessToken,
  onTokenRefreshed: (accessToken, user) => {
    useAuthStore.setState((state) => ({
      accessToken,
      user: user || state.user,
      isAuthenticated: true,
    }));
    scheduleProactiveRefresh(accessToken);
    broadcastAuthEvent({ type: 'TOKEN_REFRESHED', accessToken, user });
  },
  onAuthFailure: () => {
    clearProactiveTimer();
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
    });
    broadcastAuthEvent({ type: 'LOGOUT' });
  },
});

function handleCrossTabMessage(msg) {
  if (!msg || msg.sender === TAB_ID) return;
  if (msg.type === 'LOGOUT') {
    clearProactiveTimer();
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
    });
    if (
      typeof window !== 'undefined' &&
      !['/', '/login', '/register', '/no-access'].includes(window.location.pathname)
    ) {
      window.location.replace('/login');
    }
  } else if (msg.type === 'TOKEN_REFRESHED' && msg.accessToken) {
    useAuthStore.setState((state) => ({
      accessToken: msg.accessToken,
      user: msg.user || state.user,
      isAuthenticated: true,
      isLoading: false,
    }));
    scheduleProactiveRefresh(msg.accessToken);
  }
}

if (typeof window !== 'undefined') {
  if (typeof BroadcastChannel !== 'undefined') {
    authChannel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    authChannel.onmessage = (event) => handleCrossTabMessage(event.data);
  }

  window.addEventListener('storage', (event) => {
    if (event.key === AUTH_STORAGE_EVENT_KEY && event.newValue) {
      try {
        handleCrossTabMessage(JSON.parse(event.newValue));
      } catch {
        // Ignore malformed storage payload
      }
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      wasHiddenAt = Date.now();
      return;
    }
    if (document.visibilityState === 'visible') {
      const state = useAuthStore.getState();
      if (!state.isAuthenticated || !state.accessToken) return;
      const expMs = decodeJwtExpMs(state.accessToken);
      const nearExpiry = !expMs || expMs - Date.now() < 65_000;
      const hiddenLong = wasHiddenAt && Date.now() - wasHiddenAt > 30_000;
      wasHiddenAt = null;
      if (nearExpiry || hiddenLong) {
        state.refreshSession({ silent: true });
      }
    }
  });

  window.addEventListener('online', () => {
    const state = useAuthStore.getState();
    if (!state.isAuthenticated || !state.accessToken) return;
    const expMs = decodeJwtExpMs(state.accessToken);
    if (!expMs || expMs - Date.now() < 65_000) {
      state.refreshSession({ silent: true });
    }
  });
}
