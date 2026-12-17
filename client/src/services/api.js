import axios from 'axios';
import toast from 'react-hot-toast';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const SKIP_REFRESH_PATHS = ['/auth/refresh', '/auth/login', '/auth/register', '/auth/logout'];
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

let isRefreshing = false;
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
    } else if (!error.response && error.message === 'Network Error') {
      showDeduplicatedErrorToast('Network error: server unreachable');
    } else if (status >= 500 && !requestUrl.includes('/ai/search')) {
      showDeduplicatedErrorToast(error.response?.data?.message || 'Server error. Please try again.');
    }

    if (status !== 401 || !originalRequest || originalRequest._retry || shouldSkipRefresh) {
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      }).then((newToken) => {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      });
    }

    originalRequest._retry = true;
    isRefreshing = true;

    try {
      const response = await api.post('/auth/refresh');
      const { accessToken, user } = response.data.data;

      authHandlers.onTokenRefreshed(accessToken, user);
      processQueue(null, accessToken);

      originalRequest.headers.Authorization = `Bearer ${accessToken}`;
      return api(originalRequest);
    } catch (refreshError) {
      processQueue(refreshError, null);
      authHandlers.onAuthFailure();

      if (window.location.pathname !== '/login') {
        window.location.replace('/login');
      }
      return Promise.reject(refreshError);
    } finally {
      isRefreshing = false;
    }
  }
);

