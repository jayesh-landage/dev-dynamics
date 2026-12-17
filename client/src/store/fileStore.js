import toast from 'react-hot-toast';
import { create } from 'zustand';
import { fileService } from '../services/file.service.js';
import { useRoomStore } from './roomStore.js';

function getStorageKey(roomId) {
  return `devdynamics-room-tabs:${roomId}`;
}

function loadPersistedTabs(roomId) {
  if (!roomId) return null;
  try {
    const raw = localStorage.getItem(getStorageKey(roomId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function savePersistedTabs(roomId, { openTabIds, activeFileId, expandedFolderIds }) {
  if (!roomId) return;
  try {
    localStorage.setItem(
      getStorageKey(roomId),
      JSON.stringify({ openTabIds, activeFileId, expandedFolderIds })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export const useFileStore = create((set, get) => ({
  roomId: null,
  files: [],
  isLoading: false,
  openTabIds: [],
  activeFileId: null,
  expandedFolderIds: [],
  selectedNodeId: null,

  fetchFiles: async (roomId) => {
    set({ isLoading: true, roomId });
    try {
      const files = await fileService.listFiles(roomId);
      const validFileIds = new Set(files.filter((f) => f.type === 'file').map((f) => f._id));
      const validFolderIds = new Set(files.filter((f) => f.type === 'folder').map((f) => f._id));

      const persisted = loadPersistedTabs(roomId);
      let openTabIds;
      let activeFileId;
      let expandedFolderIds;

      if (persisted) {
        openTabIds = (persisted.openTabIds || []).filter((id) => validFileIds.has(id));
        activeFileId = validFileIds.has(persisted.activeFileId)
          ? persisted.activeFileId
          : openTabIds[0] || null;
        expandedFolderIds = (persisted.expandedFolderIds || []).filter((id) =>
          validFolderIds.has(id)
        );
      } else {
        const firstFile = files.find((f) => f.type === 'file');
        openTabIds = firstFile ? [firstFile._id] : [];
        activeFileId = firstFile ? firstFile._id : null;
        expandedFolderIds = [];
      }

      set({
        roomId,
        files,
        isLoading: false,
        openTabIds,
        activeFileId,
        expandedFolderIds,
        selectedNodeId: activeFileId,
      });
      useRoomStore.getState().setRoomFiles(files);
      savePersistedTabs(roomId, { openTabIds, activeFileId, expandedFolderIds });
      return files;
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  createItem: async (roomId, payload) => {
    const item = await fileService.createFile(roomId, payload);
    set((state) => {
      const exists = state.files.some((f) => f._id === item._id);
      const nextFiles = exists ? state.files : [...state.files, item];
      const nextExpanded =
        item.parentId && !state.expandedFolderIds.includes(item.parentId)
          ? [...state.expandedFolderIds, item.parentId]
          : state.expandedFolderIds;

      let nextOpenTabs = state.openTabIds;
      let nextActive = state.activeFileId;

      if (item.type === 'file') {
        if (!nextOpenTabs.includes(item._id)) {
          nextOpenTabs = [...nextOpenTabs, item._id];
        }
        nextActive = item._id;
      }

      savePersistedTabs(roomId, {
        openTabIds: nextOpenTabs,
        activeFileId: nextActive,
        expandedFolderIds: nextExpanded,
      });
      useRoomStore.getState().setRoomFiles(nextFiles);

      return {
        files: nextFiles,
        expandedFolderIds: nextExpanded,
        openTabIds: nextOpenTabs,
        activeFileId: nextActive,
        selectedNodeId: item._id,
      };
    });
    return item;
  },

  renameOrMoveItem: async (roomId, fileId, payload) => {
    const updated = await fileService.updateFile(roomId, fileId, payload);
    if (updated.type === 'folder') {
      // Refetch so descendant paths recomputed on the server stay 100% consistent
      const files = await fileService.listFiles(roomId);
      set((state) => {
        const nextExpanded =
          updated.parentId && !state.expandedFolderIds.includes(updated.parentId)
            ? [...state.expandedFolderIds, updated.parentId]
            : state.expandedFolderIds;
        savePersistedTabs(roomId, {
          openTabIds: state.openTabIds,
          activeFileId: state.activeFileId,
          expandedFolderIds: nextExpanded,
        });
        useRoomStore.getState().setRoomFiles(files);
        return { files, expandedFolderIds: nextExpanded };
      });
    } else {
      set((state) => {
        const nextFiles = state.files.map((f) => (f._id === updated._id ? updated : f));
        useRoomStore.getState().setRoomFiles(nextFiles);
        return { files: nextFiles };
      });
    }
    return updated;
  },

  deleteItem: async (roomId, fileId) => {
    const { deletedIds } = await fileService.deleteFile(roomId, fileId);
    const deletedSet = new Set(deletedIds);

    set((state) => {
      const nextFiles = state.files.filter((f) => !deletedSet.has(f._id));
      const closedIndex = state.openTabIds.indexOf(state.activeFileId);
      const nextOpenTabs = state.openTabIds.filter((id) => !deletedSet.has(id));
      let nextActive = state.activeFileId;

      if (deletedSet.has(nextActive)) {
        const fallbackIdx = Math.min(Math.max(closedIndex, 0), nextOpenTabs.length - 1);
        nextActive = nextOpenTabs[fallbackIdx] || null;
      }

      const nextExpanded = state.expandedFolderIds.filter((id) => !deletedSet.has(id));
      savePersistedTabs(roomId, {
        openTabIds: nextOpenTabs,
        activeFileId: nextActive,
        expandedFolderIds: nextExpanded,
      });
      useRoomStore.getState().setRoomFiles(nextFiles);

      return {
        files: nextFiles,
        openTabIds: nextOpenTabs,
        activeFileId: nextActive,
        expandedFolderIds: nextExpanded,
        selectedNodeId: deletedSet.has(state.selectedNodeId) ? nextActive : state.selectedNodeId,
      };
    });
  },

  openFile: (fileId) => {
    const state = get();
    const target = state.files.find((f) => f._id === fileId && f.type === 'file');
    if (!target) return;

    const nextOpenTabs = state.openTabIds.includes(fileId)
      ? state.openTabIds
      : [...state.openTabIds, fileId];

    savePersistedTabs(state.roomId, {
      openTabIds: nextOpenTabs,
      activeFileId: fileId,
      expandedFolderIds: state.expandedFolderIds,
    });

    set({
      openTabIds: nextOpenTabs,
      activeFileId: fileId,
      selectedNodeId: fileId,
    });
  },

  closeTab: (fileId) => {
    const state = get();
    const idx = state.openTabIds.indexOf(fileId);
    if (idx === -1) return;

    const nextOpenTabs = state.openTabIds.filter((id) => id !== fileId);
    let nextActive = state.activeFileId;

    if (nextActive === fileId) {
      const neighborIndex = idx < nextOpenTabs.length ? idx : nextOpenTabs.length - 1;
      nextActive = nextOpenTabs[neighborIndex] || null;
    }

    savePersistedTabs(state.roomId, {
      openTabIds: nextOpenTabs,
      activeFileId: nextActive,
      expandedFolderIds: state.expandedFolderIds,
    });

    set({
      openTabIds: nextOpenTabs,
      activeFileId: nextActive,
    });
  },

  setActiveFile: (fileId) => {
    const state = get();
    savePersistedTabs(state.roomId, {
      openTabIds: state.openTabIds,
      activeFileId: fileId,
      expandedFolderIds: state.expandedFolderIds,
    });
    set({ activeFileId: fileId, selectedNodeId: fileId });
  },

  setSelectedNode: (nodeId) => set({ selectedNodeId: nodeId }),

  toggleFolder: (folderId) => {
    const state = get();
    const exists = state.expandedFolderIds.includes(folderId);
    const nextExpanded = exists
      ? state.expandedFolderIds.filter((id) => id !== folderId)
      : [...state.expandedFolderIds, folderId];

    savePersistedTabs(state.roomId, {
      openTabIds: state.openTabIds,
      activeFileId: state.activeFileId,
      expandedFolderIds: nextExpanded,
    });

    set({ expandedFolderIds: nextExpanded });
  },

  collapseAll: () => {
    const state = get();
    savePersistedTabs(state.roomId, {
      openTabIds: state.openTabIds,
      activeFileId: state.activeFileId,
      expandedFolderIds: [],
    });
    set({ expandedFolderIds: [] });
  },

  applyFilesChanged: async (payload, currentUserId) => {
    const state = get();
    if (!payload || payload.roomId !== state.roomId) return;

    const { action, item, deletedIds, actorId, actorName } = payload;

    if (action === 'created' && item) {
      set((prev) => {
        if (prev.files.some((f) => f._id === item._id)) return prev;
        const nextFiles = [...prev.files, item];
        useRoomStore.getState().setRoomFiles(nextFiles);
        return { files: nextFiles };
      });
      return;
    }

    if ((action === 'renamed' || action === 'moved') && item) {
      if (item.type === 'folder') {
        const files = await fileService.listFiles(state.roomId);
        set({ files });
        useRoomStore.getState().setRoomFiles(files);
      } else {
        set((prev) => {
          const nextFiles = prev.files.map((f) => (f._id === item._id ? item : f));
          useRoomStore.getState().setRoomFiles(nextFiles);
          return { files: nextFiles };
        });
      }
      return;
    }

    if (action === 'deleted') {
      const idsToRemove = new Set(deletedIds || (item?._id ? [item._id] : []));
      const hadOpenDeletedTab = state.openTabIds.some((id) => idsToRemove.has(id));

      if (actorId && actorId !== currentUserId && hadOpenDeletedTab && item?.name) {
        toast(`${item.name} was deleted by ${actorName || 'a collaborator'}`, { icon: '🗑️' });
      }

      set((prev) => {
        const nextFiles = prev.files.filter((f) => !idsToRemove.has(f._id));
        const closedIdx = prev.openTabIds.indexOf(prev.activeFileId);
        const nextOpenTabs = prev.openTabIds.filter((id) => !idsToRemove.has(id));
        let nextActive = prev.activeFileId;

        if (idsToRemove.has(nextActive)) {
          const fallbackIdx = Math.min(Math.max(closedIdx, 0), nextOpenTabs.length - 1);
          nextActive = nextOpenTabs[fallbackIdx] || null;
        }

        const nextExpanded = prev.expandedFolderIds.filter((id) => !idsToRemove.has(id));
        savePersistedTabs(prev.roomId, {
          openTabIds: nextOpenTabs,
          activeFileId: nextActive,
          expandedFolderIds: nextExpanded,
        });
        useRoomStore.getState().setRoomFiles(nextFiles);

        return {
          files: nextFiles,
          openTabIds: nextOpenTabs,
          activeFileId: nextActive,
          expandedFolderIds: nextExpanded,
        };
      });
    }
  },

  clearFiles: () =>
    set({
      roomId: null,
      files: [],
      isLoading: false,
      openTabIds: [],
      activeFileId: null,
      expandedFolderIds: [],
      selectedNodeId: null,
    }),
}));

