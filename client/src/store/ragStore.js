import { create } from 'zustand';
import { ragService } from '../services/rag.service.js';

export const useRagStore = create((set) => ({
  indexStatus: null,
  isLoadingStatus: false,
  isTriggeringIndex: false,
  searchResults: [],
  usedQuery: '',
  isSearching: false,
  searchError: null,

  fetchIndexStatus: async (roomId) => {
    if (!roomId) return;
    set({ isLoadingStatus: true });
    try {
      const index = await ragService.getIndexStatus(roomId);
      set({ indexStatus: index, isLoadingStatus: false });
    } catch {
      set({ isLoadingStatus: false });
    }
  },

  triggerIndex: async (roomId, force = false) => {
    if (!roomId) return null;
    set({ isTriggeringIndex: true });
    try {
      const index = await ragService.triggerIndex(roomId, force);
      set({ indexStatus: index, isTriggeringIndex: false });
      return index;
    } catch (error) {
      set({ isTriggeringIndex: false });
      throw error;
    }
  },

  applyRagStatus: (payload) => {
    set({
      indexStatus: {
        roomId: payload.roomId,
        status: payload.status,
        filesIndexed: payload.filesIndexed ?? 0,
        chunksIndexed: payload.chunksIndexed ?? 0,
        lastIndexedAt: payload.lastIndexedAt ?? null,
        lastError: payload.lastError ?? null,
        embeddingModel: payload.embeddingModel ?? '',
      },
    });
  },

  searchCode: async (roomId, payload) => {
    set({ isSearching: true, searchError: null });
    try {
      const data = await ragService.searchCode(roomId, payload);
      set({
        searchResults: data.chunks || [],
        usedQuery: data.usedQuery || '',
        isSearching: false,
      });
      return data;
    } catch (error) {
      const msg = error?.response?.data?.message || 'Search failed';
      set({ isSearching: false, searchError: msg, searchResults: [] });
      throw error;
    }
  },

  resetRagState: () =>
    set({
      indexStatus: null,
      isLoadingStatus: false,
      isTriggeringIndex: false,
      searchResults: [],
      usedQuery: '',
      isSearching: false,
      searchError: null,
    }),
}));

