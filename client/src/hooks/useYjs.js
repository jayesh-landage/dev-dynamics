import { useEffect, useState } from 'react';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import { authService } from '../services/auth.service.js';
import { useAuthStore } from '../store/authStore.js';

function getYjsBaseUrl() {
  if (import.meta.env.VITE_YJS_URL) {
    return import.meta.env.VITE_YJS_URL;
  }
  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  return `${apiUrl.replace(/^http/, 'ws').replace(/\/api\/?$/, '')}/yjs`;
}

/**
 * Manages a single Y.Doc and authenticated WebsocketProvider per room visit.
 * Automatically refreshes expired access tokens before reconnects and cleans up on unmount.
 * @param {string} roomId
 */
export function useYjs(roomId) {
  const user = useAuthStore((state) => state.user);
  const accessToken = useAuthStore((state) => state.accessToken);

  const [session, setSession] = useState(null);
  const [status, setStatus] = useState('connecting');
  const [synced, setSynced] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!roomId || !accessToken) return undefined;

    let destroyed = false;
    let isRefreshingToken = false;
    let saveIndicatorTimer = null;

    const ydoc = new Y.Doc();
    const provider = new WebsocketProvider(getYjsBaseUrl(), roomId, ydoc, {
      params: { token: accessToken },
    });

    const currentUser = useAuthStore.getState().user;
    if (currentUser) {
      provider.awareness.setLocalStateField('user', {
        id: currentUser._id || currentUser.id,
        name: currentUser.name,
        color: currentUser.color,
        avatar: currentUser.avatar || '',
      });
    }
    provider.awareness.setLocalStateField('isTyping', false);
    provider.awareness.setLocalStateField('cursor', null);
    provider.awareness.setLocalStateField('viewport', null);

    const handleDocUpdate = (_update, origin) => {
      if (destroyed) return;
      // Only show saving activity for local user edits, not initial remote sync
      if (origin !== provider && origin !== 'persistence') {
        setIsSaving(true);
        if (saveIndicatorTimer) clearTimeout(saveIndicatorTimer);
        saveIndicatorTimer = setTimeout(() => {
          if (!destroyed) setIsSaving(false);
        }, 2200);
      }
    };

    const handleSync = (isSynced) => {
      if (!destroyed) {
        setSynced(Boolean(isSynced));
      }
    };

    const handleConnectionClose = (event) => {
      if (destroyed) return;
      // 4003 = removed/kicked, 4004 = room deleted
      if (event?.code === 4003 || event?.code === 4004) {
        provider.disconnect();
      }
    };

    const handleStatus = async ({ status: nextStatus }) => {
      if (destroyed) return;
      setStatus(nextStatus);

      if (nextStatus === 'disconnected' && provider.shouldConnect && !isRefreshingToken) {
        isRefreshingToken = true;
        try {
          const latestToken = useAuthStore.getState().accessToken;
          if (latestToken) {
            provider.params = { token: latestToken };
          }
          const { accessToken: freshToken, user: freshUser } = await authService.refresh();
          if (destroyed) return;

          useAuthStore.setState((state) => ({
            accessToken: freshToken,
            user: freshUser || state.user,
            isAuthenticated: true,
          }));
          provider.params = { token: freshToken };
        } catch {
          if (!destroyed) {
            provider.disconnect();
          }
        } finally {
          isRefreshingToken = false;
        }
      }
    };

    const handleWindowOffline = () => {
      if (destroyed) return;
      setStatus('disconnected');
      setSynced(false);
      provider.disconnect();
    };

    const handleWindowOnline = () => {
      if (destroyed) return;
      const latestToken = useAuthStore.getState().accessToken;
      if (latestToken) {
        provider.params = { token: latestToken };
      }
      setStatus('connecting');
      provider.connect();
    };

    ydoc.on('update', handleDocUpdate);
    provider.on('sync', handleSync);
    provider.on('connection-close', handleConnectionClose);
    provider.on('status', handleStatus);
    window.addEventListener('offline', handleWindowOffline);
    window.addEventListener('online', handleWindowOnline);

    setStatus(navigator.onLine ? 'connecting' : 'disconnected');
    setSynced(false);
    setSession({ ydoc, provider, awareness: provider.awareness });

    return () => {
      destroyed = true;
      if (saveIndicatorTimer) clearTimeout(saveIndicatorTimer);
      window.removeEventListener('offline', handleWindowOffline);
      window.removeEventListener('online', handleWindowOnline);
      ydoc.off('update', handleDocUpdate);
      provider.off('sync', handleSync);
      provider.off('connection-close', handleConnectionClose);
      provider.off('status', handleStatus);
      provider.destroy();
      ydoc.destroy();
      setSession(null);
      setSynced(false);
      setIsSaving(false);
    };
    // Intentionally scoped to roomId; token updates on reconnect are handled via provider.params
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

  useEffect(() => {
    if (session?.awareness && user) {
      session.awareness.setLocalStateField('user', {
        id: user._id || user.id,
        name: user.name,
        color: user.color,
        avatar: user.avatar || '',
      });
    }
  }, [session, user]);

  useEffect(() => {
    if (session?.provider && accessToken) {
      session.provider.params = { token: accessToken };
    }
  }, [session, accessToken]);

  return {
    ydoc: session?.ydoc || null,
    provider: session?.provider || null,
    awareness: session?.awareness || null,
    status,
    synced,
    isSaving,
  };
}

