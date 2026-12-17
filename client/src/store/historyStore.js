import { create } from 'zustand';
import { snapshotService } from '../services/snapshot.service.js';

export const useHistoryStore = create((set) => ({
  snapshots: [],
  isLoading: false,
  isSaving: false,

  fetchSnapshots: async (roomId) => {
    if (!roomId) return;
    set({ isLoading: true });
    try {
      const snapshots = await snapshotService.listSnapshots(roomId);
      set({ snapshots, isLoading: false });
    } catch {
      set({ isLoading: false });
    }
  },

  createSnapshot: async (roomId, label) => {
    set({ isSaving: true });
    try {
      const snapshot = await snapshotService.createSnapshot(roomId, label);
      set((state) => ({
        isSaving: false,
        snapshots: state.snapshots.some((s) => s._id === snapshot._id)
          ? state.snapshots
          : [snapshot, ...state.snapshots],
      }));
      return snapshot;
    } catch (error) {
      set({ isSaving: false });
      throw error;
    }
  },

  applySnapshotCreated: (snapshot) => {
    if (!snapshot) return;
    set((state) => ({
      snapshots: state.snapshots.some((s) => s._id === snapshot._id)
        ? state.snapshots
        : [snapshot, ...state.snapshots],
    }));
  },

  removeSnapshotLocal: (snapshotId) =>
    set((state) => ({
      snapshots: state.snapshots.filter((s) => s._id !== snapshotId),
    })),

  resetHistoryState: () => set({ snapshots: [], isLoading: false, isSaving: false }),
}));
