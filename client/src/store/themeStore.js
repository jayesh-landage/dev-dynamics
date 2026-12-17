import { create } from 'zustand';
import { persist } from 'zustand/middleware';

function resolveTheme(mode) {
  if (mode === 'system') {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'dark';
  }
  return mode === 'light' ? 'light' : 'dark';
}

function applyThemeToDom(resolved) {
  if (typeof document === 'undefined') return;
  const isDark = resolved === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
}

export const useThemeStore = create(
  persist(
    (set, get) => ({
      theme: 'dark',
      resolvedTheme: resolveTheme('dark'),

      setTheme: (theme) => {
        const resolved = resolveTheme(theme);
        applyThemeToDom(resolved);
        set({ theme, resolvedTheme: resolved });
      },

      cycleTheme: () => {
        const order = ['dark', 'light', 'system'];
        const curr = get().theme;
        const next = order[(order.indexOf(curr) + 1) % order.length];
        get().setTheme(next);
      },

      syncSystemTheme: () => {
        if (get().theme === 'system') {
          const resolved = resolveTheme('system');
          applyThemeToDom(resolved);
          set({ resolvedTheme: resolved });
        }
      },
    }),
    {
      name: 'devdynamics-app-theme',
      onRehydrateStorage: () => (state) => {
        if (state) {
          const resolved = resolveTheme(state.theme);
          applyThemeToDom(resolved);
          state.resolvedTheme = resolved;
        }
      },
    }
  )
);

if (typeof window !== 'undefined' && window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    useThemeStore.getState().syncSystemTheme();
  });
}
