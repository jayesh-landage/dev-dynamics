import { create } from 'zustand';
import { runService } from '../services/run.service.js';

function getStdinKey(roomId) {
  return `devdynamics-stdin:${roomId}`;
}

function loadShareSetting() {
  try {
    const raw = localStorage.getItem('devdynamics-share-output');
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export const useRunStore = create((set, get) => ({
  currentRun: null,
  history: [],
  isLoadingHistory: false,
  isTriggering: false,
  stdinByRoom: {},
  shareOutput: loadShareSetting(),
  bottomTab: 'output',
  activityNotice: null,

  setBottomTab: (bottomTab) => set({ bottomTab }),

  setShareOutput: (shareOutput) => {
    try {
      localStorage.setItem('devdynamics-share-output', String(shareOutput));
    } catch {
      // Ignore storage errors
    }
    set({ shareOutput });
  },

  getStdinForRoom: (roomId) => {
    const inMem = get().stdinByRoom[roomId];
    if (inMem !== undefined) return inMem;
    try {
      return localStorage.getItem(getStdinKey(roomId)) || '';
    } catch {
      return '';
    }
  },

  setStdinForRoom: (roomId, value) => {
    try {
      if (value) localStorage.setItem(getStdinKey(roomId), value);
      else localStorage.removeItem(getStdinKey(roomId));
    } catch {
      // Ignore storage errors
    }
    set((state) => ({
      stdinByRoom: { ...state.stdinByRoom, [roomId]: value },
    }));
  },

  setTriggering: (isTriggering) => set({ isTriggering }),

  fetchHistory: async (roomId) => {
    if (!roomId) return;
    set({ isLoadingHistory: true });
    try {
      const runs = await runService.listRuns(roomId, 20);
      set({ history: runs, isLoadingHistory: false });
    } catch {
      set({ isLoadingHistory: false });
    }
  },

  selectRun: async (roomId, runId) => {
    const run = await runService.getRun(roomId, runId);
    set({ currentRun: run, activityNotice: null, bottomTab: 'output' });
    return run;
  },

  clearOutput: () => set({ currentRun: null, activityNotice: null }),

  applyRunQueued: (payload) => {
    set((state) => ({
      currentRun:
        state.currentRun?._id === payload.runId
          ? { ...state.currentRun, status: 'queued', queuePosition: payload.position }
          : state.currentRun,
    }));
  },

  applyRunStarted: (payload, currentUserId) => {
    const isSelf = payload.user?.id === currentUserId;
    if (!payload.shared && !isSelf) {
      set({
        activityNotice: `${payload.user?.name || 'A collaborator'} is running ${payload.fileName}...`,
      });
      return;
    }

    set({
      activityNotice: null,
      currentRun: {
        _id: payload.runId,
        roomId: payload.roomId,
        userId: payload.user?.id,
        user: payload.user,
        entryFile: payload.fileName,
        language: payload.language,
        shared: payload.shared,
        status: 'running',
        stdout: '',
        stderr: '',
        compileOutput: '',
        createdAt: new Date().toISOString(),
      },
    });
  },

  applyRunResult: (payload, currentUserId) => {
    const { run } = payload;
    if (!run) return;
    const isSelf = run.userId === currentUserId;

    // Non-shared run from another user: show minimal activity notice without output
    if (!run.shared && !isSelf) {
      set({
        activityNotice: `${run.user?.name || 'A collaborator'} ran ${run.entryFile}`,
      });
      return;
    }

    set((state) => {
      const filtered = state.history.filter((item) => item._id !== run._id);
      const previewItem = {
        ...run,
        stdoutPreview: (run.stdout || '').slice(0, 120),
        stderrPreview: (run.stderr || '').slice(0, 120),
      };
      return {
        activityNotice: null,
        currentRun: run,
        history: [previewItem, ...filtered].slice(0, 50),
      };
    });
  },

  resetRunState: () =>
    set({
      currentRun: null,
      history: [],
      isLoadingHistory: false,
      isTriggering: false,
      activityNotice: null,
      bottomTab: 'output',
    }),
}));

