import { create } from 'zustand';

function getWatchesKey(roomId) {
  return `devdynamics-debug-watches:${roomId}`;
}

export const useDebugStore = create((set, get) => ({
  session: null,
  trace: null,
  step: 0,
  selectedFrame: 0,
  followController: true,
  inlineValues: false,
  breakpoints: [],
  isRecording: false,
  recordingProgress: '',
  recordError: null,
  controlRequest: null,
  watchesByRoom: {},
  isCodeStale: false,

  setRecording: (isRecording, recordingProgress = '') =>
    set({ isRecording, recordingProgress, ...(isRecording ? { recordError: null } : {}) }),

  setRecordError: (recordError) => set({ recordError, isRecording: false, recordingProgress: '' }),

  setSessionAndTrace: (session, trace, initialStep = 0) =>
    set({
      session,
      trace,
      step: initialStep,
      selectedFrame: 0,
      followController: true,
      isRecording: false,
      recordingProgress: '',
      recordError: null,
      isCodeStale: false,
    }),

  updateSessionMeta: (session) => set({ session }),

  setStep: (step, { fromController = false } = {}) =>
    set((state) => ({
      step,
      selectedFrame: 0,
      followController: fromController ? state.followController : state.followController,
    })),

  setSelectedFrame: (selectedFrame) => set({ selectedFrame }),

  setFollowController: (followController) => set({ followController }),

  toggleInlineValues: () => set((state) => ({ inlineValues: !state.inlineValues })),

  setBreakpoints: (breakpoints) => set({ breakpoints }),

  setControlRequest: (controlRequest) => set({ controlRequest }),

  setIsCodeStale: (isCodeStale) => set({ isCodeStale }),

  getWatchesForRoom: (roomId) => {
    const inMem = get().watchesByRoom[roomId];
    if (inMem !== undefined) return inMem;
    try {
      const raw = localStorage.getItem(getWatchesKey(roomId));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  addWatch: (roomId, expr) => {
    const trimmed = expr.trim();
    if (!trimmed) return;
    const current = get().getWatchesForRoom(roomId);
    if (current.includes(trimmed)) return;
    const next = [...current, trimmed];
    try {
      localStorage.setItem(getWatchesKey(roomId), JSON.stringify(next));
    } catch {
      // ignore
    }
    set((state) => ({
      watchesByRoom: { ...state.watchesByRoom, [roomId]: next },
    }));
  },

  removeWatch: (roomId, expr) => {
    const current = get().getWatchesForRoom(roomId);
    const next = current.filter((item) => item !== expr);
    try {
      localStorage.setItem(getWatchesKey(roomId), JSON.stringify(next));
    } catch {
      // ignore
    }
    set((state) => ({
      watchesByRoom: { ...state.watchesByRoom, [roomId]: next },
    }));
  },

  clearSession: () =>
    set({
      session: null,
      trace: null,
      step: 0,
      selectedFrame: 0,
      followController: true,
      controlRequest: null,
      isCodeStale: false,
    }),

  resetDebugState: () =>
    set({
      session: null,
      trace: null,
      step: 0,
      selectedFrame: 0,
      followController: true,
      breakpoints: [],
      isRecording: false,
      recordingProgress: '',
      recordError: null,
      controlRequest: null,
      isCodeStale: false,
    }),
}));
