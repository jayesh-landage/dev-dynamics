import { create } from 'zustand';

let flashTimer = null;

function areUserSummariesEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (
      x.userId !== y.userId ||
      x.name !== y.name ||
      x.color !== y.color ||
      x.activeFileId !== y.activeFileId ||
      x.isTyping !== y.isTyping ||
      x.cursor?.line !== y.cursor?.line ||
      x.cursor?.column !== y.cursor?.column ||
      x.cursor?.fileId !== y.cursor?.fileId ||
      x.viewport?.topLine !== y.viewport?.topLine
    ) {
      return false;
    }
  }
  return true;
}

export const useAwarenessStore = create((set, get) => ({
  // Deduplicated remote collaborators keyed by userId (for UI lists/bars)
  remoteCollaborators: [],
  // Map of userId -> { activeFileId, isTyping, cursor, viewport, clientIds } for fast lookup
  collaboratorsByUserId: {},
  followingUser: null, // { userId, name, color } | null
  flashingClientIds: [],
  jumpRequest: null, // { clientId, userId, line, column, nonce }

  syncFromAwareness: (remoteCollaborators, collaboratorsByUserId) => {
    const prev = get().remoteCollaborators;
    const { followingUser } = get();

    // Stop following automatically if the followed user has no remaining awareness states
    let nextFollowing = followingUser;
    if (followingUser && !collaboratorsByUserId[followingUser.userId]) {
      nextFollowing = null;
    }

    if (areUserSummariesEqual(prev, remoteCollaborators) && nextFollowing === followingUser) {
      return;
    }

    set({
      remoteCollaborators,
      collaboratorsByUserId,
      followingUser: nextFollowing,
    });
  },

  startFollowing: (user) => {
    if (!user?.userId) return;
    set({
      followingUser: {
        userId: user.userId,
        name: user.name,
        color: user.color,
      },
    });
  },

  stopFollowing: () => {
    if (get().followingUser !== null) {
      set({ followingUser: null });
    }
  },

  requestJumpToUser: (collaborator) => {
    if (!collaborator) return;
    set({
      jumpRequest: {
        userId: collaborator.userId,
        clientId: collaborator.primaryClientId,
        fileId: collaborator.cursor?.fileId || collaborator.activeFileId,
        line: collaborator.cursor?.line || collaborator.viewport?.topLine || 1,
        column: collaborator.cursor?.column || 1,
        nonce: Date.now(),
      },
    });
    get().triggerFlash(collaborator.clientIds || [collaborator.primaryClientId]);
  },

  triggerFlash: (clientIds) => {
    if (flashTimer) clearTimeout(flashTimer);
    set({ flashingClientIds: clientIds.filter((id) => id != null) });
    flashTimer = setTimeout(() => {
      set({ flashingClientIds: [] });
      flashTimer = null;
    }, 1200);
  },

  resetAwareness: () => {
    if (flashTimer) {
      clearTimeout(flashTimer);
      flashTimer = null;
    }
    set({
      remoteCollaborators: [],
      collaboratorsByUserId: {},
      followingUser: null,
      flashingClientIds: [],
      jumpRequest: null,
    });
  },
}));

