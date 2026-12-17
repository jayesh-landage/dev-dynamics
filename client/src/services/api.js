import axios from 'axios';
import toast from 'react-hot-toast';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const SKIP_REFRESH_PATHS = ['/auth/refresh', '/auth/login', '/auth/register', '/auth/logout'];
const COLD_START_STATUSES = new Set([502, 503, 504]);
const DEFAULT_RETRY_DELAYS_MS = [1000, 2000, 4000];
const recentToasts = new Map();

/**
 * Shows an error toast while deduplicating identical messages within a 3-second window.
 */
export function showDeduplicatedErrorToast(message) {
  if (!message) return;
  const now = Date.now();
  const prev = recentToasts.get(message) || 0;
  if (now - prev < 3000) return;
  recentToasts.set(message, now);
  toast.error(message);
}

let authHandlers = {
  getAccessToken: () => null,
  onTokenRefreshed: () => {},
  onAuthFailure: () => {},
};

/**
 * Registers store callbacks so the Axios interceptors avoid circular imports.
 * @param {object} handlers
 */
export function registerAuthHandlers(handlers) {
  authHandlers = { ...authHandlers, ...handlers };
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
});

api.interceptors.request.use(
  (config) => {
    const token = authHandlers.getAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let activeRefreshPromise = null;
let failedQueue = [];

function processQueue(error, token = null) {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) {
      reject(error);
    } else {
      resolve(token);
    }
  });
  failedQueue = [];
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientColdStartError(error) {
  if (!error) return false;
  if (!error.response) return true; // Network / connection error while waking up
  return COLD_START_STATUSES.has(error.response.status);
}

function isAuthRejectionError(error) {
  const status = error?.response?.status;
  return status === 401 || status === 403;
}

/**
 * Single-flight refresh with Render free-tier cold-start retries (up to 3 attempts with backoff).
 * Only rejects as an expired session on a real 401/403 from /auth/refresh.
 * @param {{ retryDelaysMs?: number[], silentOnAuthError?: boolean }} [options]
 * @returns {Promise<{ accessToken: string, user: object }>}
 */
export function performRefreshWithRetry({
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  silentOnAuthError = false,
} = {}) {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    let wakeupToastShown = false;

    try {
      for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
        try {
          const response = await api.post('/auth/refresh');
          if (wakeupToastShown) {
            toast.dismiss('server-wakeup');
          }
          const data = response.data.data;
          authHandlers.onTokenRefreshed(data.accessToken, data.user);
          return data;
        } catch (error) {
          if (isAuthRejectionError(error)) {
            if (wakeupToastShown) toast.dismiss('server-wakeup');
            if (!silentOnAuthError) {
              authHandlers.onAuthFailure({ reason: 'expired' });
            }
            throw error;
          }

          if (isTransientColdStartError(error) && attempt < retryDelaysMs.length) {
            if (!wakeupToastShown) {
              wakeupToastShown = true;
              toast.loading('Waking up the server...', { id: 'server-wakeup' });
            }
            await sleep(retryDelaysMs[attempt]);
            continue;
          }

          if (wakeupToastShown) toast.dismiss('server-wakeup');
          throw error;
        }
      }
      throw new Error('Refresh failed');
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

/**
 * Resets internal refresh queue state (used by unit tests).
 */
export function resetRefreshState() {
  activeRefreshPromise = null;
  failedQueue = [];
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const requestUrl = originalRequest?.url || '';

    const shouldSkipRefresh = SKIP_REFRESH_PATHS.some((path) => requestUrl.includes(path));

    if (status === 429) {
      const retryAfter = error.response?.headers?.['retry-after'];
      const baseMsg = error.response?.data?.message || 'Too many requests. Please slow down.';
      const msg = retryAfter ? `${baseMsg} (retry after ${retryAfter}s)` : baseMsg;
      showDeduplicatedErrorToast(msg);
    } else if (!error.response && error.message === 'Network Error' && !requestUrl.includes('/auth/refresh')) {
      showDeduplicatedErrorToast('Network error: server unreachable');
    } else if (
      status >= 500 &&
      !requestUrl.includes('/ai/search') &&
      !requestUrl.includes('/auth/refresh')
    ) {
      showDeduplicatedErrorToast(error.response?.data?.message || 'Server error. Please try again.');
    }

    if (status !== 401 || !originalRequest || originalRequest._retry || shouldSkipRefresh) {
      return Promise.reject(error);
    }

    if (activeRefreshPromise) {
      return new Promise((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      }).then((newToken) => {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      });
    }

    originalRequest._retry = true;

    try {
      const { accessToken } = await performRefreshWithRetry();
      processQueue(null, accessToken);

      originalRequest.headers.Authorization = `Bearer ${accessToken}`;
      return api(originalRequest);
    } catch (refreshError) {
      processQueue(refreshError, null);
      if (isAuthRejectionError(refreshError)) {
        showDeduplicatedErrorToast('Your session expired. Please log in again.');
        if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
          window.location.replace('/login');
        }
      }
      return Promise.reject(refreshError);
    }
  }
);
