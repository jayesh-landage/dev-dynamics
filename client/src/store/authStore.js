import { create } from 'zustand';
import { registerAuthHandlers } from '../services/api.js';
import { authService } from '../services/auth.service.js';
import { userService } from '../services/user.service.js';

let restorePromise = null;

export const useAuthStore = create((set) => ({
  user: null,
  accessToken: null,
  isAuthenticated: false,
  isLoading: true,

  setUser: (user) => {
    set({ user });
  },

  deleteAccount: async (email) => {
    await userService.deleteAccount(email);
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
    return user;
  },

  logout: async () => {
    try {
      await authService.logout();
    } finally {
      set({
        user: null,
        accessToken: null,
        isAuthenticated: false,
        isLoading: false,
      });
    }
  },

  restoreSession: async () => {
    // Deduplicate concurrent calls (e.g. React StrictMode double-mount) so refresh token rotation runs once
    if (restorePromise) {
      return restorePromise;
    }

    restorePromise = (async () => {
      set({ isLoading: true });
      try {
        const { accessToken } = await authService.refresh();
        set({ accessToken });

        const { user } = await authService.getMe();
        set({
          user,
          accessToken,
          isAuthenticated: true,
          isLoading: false,
        });
      } catch {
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
  },
  onAuthFailure: () => {
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
    });
  },
});
