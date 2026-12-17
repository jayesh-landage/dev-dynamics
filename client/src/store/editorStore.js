import { create } from 'zustand';
import { persist } from 'zustand/middleware';

const MIN_FONT_SIZE = 12;
const MAX_FONT_SIZE = 24;

export const DEFAULT_EDITOR_SETTINGS = {
  theme: 'vs-dark',
  matchAppTheme: true,
  fontSize: 14,
  fontFamily: "'JetBrains Mono', 'Fira Code', ui-monospace, monospace",
  fontLigatures: true,
  lineHeight: 21,
  tabSize: 2,
  insertSpaces: true,
  minimap: true,
  wordWrap: 'off',
  bracketPairColorization: true,
  smoothCursor: true,
  renderWhitespace: 'selection',
  formatOnPaste: false,
  lineNumbers: 'on',
};

export const useEditorStore = create(
  persist(
    (set) => ({
      ...DEFAULT_EDITOR_SETTINGS,

      setSetting: (key, value) => set({ [key]: value }),

      toggleTheme: () =>
        set((state) => ({
          matchAppTheme: false,
          theme: state.theme === 'vs-dark' ? 'light' : 'vs-dark',
        })),

      increaseFontSize: () =>
        set((state) => ({
          fontSize: Math.min(MAX_FONT_SIZE, state.fontSize + 1),
        })),

      decreaseFontSize: () =>
        set((state) => ({
          fontSize: Math.max(MIN_FONT_SIZE, state.fontSize - 1),
        })),

      setTabSize: (tabSize) =>
        set({
          tabSize: tabSize === 4 ? 4 : 2,
        }),

      toggleMinimap: () =>
        set((state) => ({
          minimap: !state.minimap,
        })),

      toggleWordWrap: () =>
        set((state) => ({
          wordWrap: state.wordWrap === 'on' ? 'off' : 'on',
        })),

      resetDefaults: () => set({ ...DEFAULT_EDITOR_SETTINGS }),
    }),
    {
      name: 'devdynamics-editor-settings',
    }
  )
);
