import { create } from 'zustand';
import { activityService } from '../services/activity.service.js';

export const useActivityStore = create((set, get) => ({
  activities: [],
  hasMore: false,
  isLoading: false,
  category: 'all',

  setCategory: (category) => set({ category }),

  fetchActivity: async (roomId, { reset = true } = {}) => {
    if (!roomId) return;
    set({ isLoading: true });
    try {
      const current = get().activities;
      const before = !reset && current.length > 0 ? current[current.length - 1]._id : undefined;
      const { activities, hasMore } = await activityService.listActivity(roomId, {
        before,
        limit: 30,
        category: get().category,
      });
      set((state) => ({
        activities: reset ? activities : [...state.activities, ...activities],
        hasMore,
        isLoading: false,
      }));
    } catch {
      set({ isLoading: false });
    }
  },

  applyActivityNew: ({ activity, coalesced }) => {
    if (!activity) return;
    set((state) => {
      if (coalesced) {
        const idx = state.activities.findIndex((a) => a._id === activity._id);
        if (idx !== -1) {
          const copy = [...state.activities];
          copy[idx] = activity;
          return { activities: copy };
        }
      }
      if (state.activities.some((a) => a._id === activity._id)) {
        return state;
      }
      return { activities: [activity, ...state.activities] };
    });
  },

  resetActivityState: () =>
    set({ activities: [], hasMore: false, isLoading: false, category: 'all' }),
}));
