import { useEffect } from 'react';
import { authService } from '../services/auth.service.js';
import { connectSocket, disconnectSocket, getSocket, updateSocketToken } from '../services/socket.js';
import { useAuthStore } from '../store/authStore.js';
import { useRoomStore } from '../store/roomStore.js';

/**
 * Maintains the single authenticated Socket.IO connection for the signed-in user.
 */
export function useSocket() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const accessToken = useAuthStore((state) => state.accessToken);
  const setSocketStatus = useRoomStore((state) => state.setSocketStatus);

  useEffect(() => {
    if (!isAuthenticated || !accessToken) {
      disconnectSocket();
      setSocketStatus('disconnected');
      return undefined;
    }

    connectSocket(accessToken, {
      onStatusChange: setSocketStatus,
      onTokenExpired: async () => {
        try {
          const { accessToken: freshToken, user } = await authService.refresh();
          useAuthStore.setState((state) => ({
            accessToken: freshToken,
            user: user || state.user,
            isAuthenticated: true,
          }));
          return freshToken;
        } catch {
          useAuthStore.setState({
            user: null,
            accessToken: null,
            isAuthenticated: false,
            isLoading: false,
          });
          return null;
        }
      },
    });

    const handleOffline = () => {
      const sock = getSocket();
      if (sock?.connected) {
        sock.disconnect();
      }
      setSocketStatus('reconnecting');
    };

    const handleOnline = () => {
      const sock = getSocket();
      if (sock && !sock.connected) {
        const latest = useAuthStore.getState().accessToken;
        if (latest) sock.auth = { token: latest };
        sock.connect();
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [isAuthenticated, accessToken, setSocketStatus]);

  useEffect(() => {
    if (accessToken) {
      updateSocketToken(accessToken);
    }
  }, [accessToken]);
}

