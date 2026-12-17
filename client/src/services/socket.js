import { io } from 'socket.io-client';

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');

let socket = null;
let isRefreshingToken = false;

/**
 * Returns the singleton Socket.IO client instance, if initialized.
 * @returns {import('socket.io-client').Socket|null}
 */
export function getSocket() {
  return socket;
}

/**
 * Connects or updates the singleton authenticated Socket.IO client.
 * @param {string} accessToken
 * @param {{ onStatusChange?: Function, onTokenExpired?: () => Promise<string|null> }} [options]
 * @returns {import('socket.io-client').Socket}
 */
export function connectSocket(accessToken, { onStatusChange, onTokenExpired } = {}) {
  if (socket) {
    socket.auth = { token: accessToken };
    if (!socket.connected) {
      onStatusChange?.('connecting');
      socket.connect();
    }
    return socket;
  }

  onStatusChange?.('connecting');

  socket = io(SOCKET_URL, {
    auth: { token: accessToken },
    withCredentials: true,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  socket.on('connect', () => {
    onStatusChange?.('connected');
  });

  socket.on('disconnect', (reason) => {
    if (reason === 'io client disconnect') {
      onStatusChange?.('disconnected');
    } else {
      onStatusChange?.('reconnecting');
    }
  });

  socket.io.on('reconnect_attempt', () => {
    onStatusChange?.('reconnecting');
  });

  socket.on('connect_error', async (error) => {
    const msg = error?.message || '';
    const isAuthError =
      msg.toLowerCase().includes('token') || msg.toLowerCase().includes('authentication');

    if (isAuthError && onTokenExpired && !isRefreshingToken) {
      isRefreshingToken = true;
      onStatusChange?.('reconnecting');
      try {
        const freshToken = await onTokenExpired();
        if (freshToken && socket) {
          socket.auth = { token: freshToken };
          socket.connect();
        }
      } finally {
        isRefreshingToken = false;
      }
      return;
    }

    onStatusChange?.('reconnecting');
  });

  return socket;
}

/**
 * Updates the auth token on the active socket instance (e.g. after Axios refresh).
 * @param {string} accessToken
 */
export function updateSocketToken(accessToken) {
  if (socket) {
    socket.auth = { token: accessToken };
  }
}

/**
 * Disconnects and clears the singleton Socket.IO client.
 */
export function disconnectSocket() {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

