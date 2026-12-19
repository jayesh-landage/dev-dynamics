import { useCallback, useEffect, useRef } from 'react';
import { useAwarenessStore } from '../store/awarenessStore.js';
import { escapeCssString, getContrastTextColor, hexToRgba, sanitizeHexColor } from '../utils/color.js';

const LABEL_VISIBLE_MS = 2000;
const TYPING_IDLE_MS = 1500;
const VIEWPORT_THROTTLE_MS = 150;

/**
 * Publishes local editor awareness (cursor, selection, typing, activeFileId, viewport)
 * and synchronizes remote awareness states + dynamic cursor/selection CSS without
 * re-rendering the parent workspace on every keystroke.
 */
export function useAwareness({ awareness, ydoc, provider, editor, editorReady, activeFileId }) {
  const styleElRef = useRef(null);
  const cursorActivityRef = useRef(new Map());
  const activeFileIdRef = useRef(activeFileId);
  activeFileIdRef.current = activeFileId;

  const flashingIds = useAwarenessStore((state) => state.flashingClientIds);
  const flashingIdsRef = useRef(flashingIds);
  flashingIdsRef.current = flashingIds;

  const rebuildStylesAndStore = useCallback(() => {
    if (!awareness || !ydoc) return;

    const currentFileId = activeFileIdRef.current;

    const now = Date.now();
    const states = awareness.getStates();
    const activityMap = cursorActivityRef.current;

    // Clean up tracked activity timers for clients that left
    for (const [clientId, entry] of activityMap.entries()) {
      if (!states.has(clientId)) {
        if (entry.timer) clearTimeout(entry.timer);
        activityMap.delete(clientId);
      }
    }

    const groupedByUser = new Map();
    const cssRules = [];
    const flashSet = new Set(flashingIdsRef.current);

    states.forEach((state, clientId) => {
      if (clientId === ydoc.clientID) return;
      if (!state?.user?.name) return;

      const userId = String(state.user.id || clientId);
      const userColor = sanitizeHexColor(state.user.color);
      const userName = state.user.name;
      const clientFileId = state.activeFileId || state.cursor?.fileId || null;
      const cursorLine = state.cursor?.line ?? state.selection?.startLine ?? null;
      const cursorCol = state.cursor?.column ?? state.selection?.startColumn ?? null;

      // Aggregate multi-tab clients under one user entry for ParticipantsList & CollaboratorsBar
      const existingUser = groupedByUser.get(userId);
      if (!existingUser) {
        groupedByUser.set(userId, {
          userId,
          name: userName,
          color: userColor,
          avatar: state.user.avatar || '',
          activeFileId: clientFileId,
          isTyping: Boolean(state.isTyping),
          cursor: state.cursor || null,
          viewport: state.viewport || null,
          primaryClientId: clientId,
          clientIds: [clientId],
        });
      } else {
        existingUser.clientIds.push(clientId);
        if (state.isTyping) existingUser.isTyping = true;
        if (clientFileId === currentFileId) {
          existingUser.activeFileId = clientFileId;
          if (state.cursor) existingUser.cursor = state.cursor;
          if (state.viewport) existingUser.viewport = state.viewport;
          existingUser.primaryClientId = clientId;
        }
      }

      // Render cursor/selection CSS only for remote clients in the currently open file
      if (!currentFileId || clientFileId !== currentFileId) {
        return;
      }

      const prevActivity = activityMap.get(clientId);
      const posSignature = `${cursorLine}:${cursorCol}:${state.selection?.endLine}:${state.selection?.endColumn}`;
      let movedAt = prevActivity?.movedAt || 0;

      if (!prevActivity || prevActivity.sig !== posSignature) {
        if (prevActivity?.timer) clearTimeout(prevActivity.timer);
        movedAt = now;
        const timer = setTimeout(() => {
          rebuildStylesAndStore();
        }, LABEL_VISIBLE_MS + 30);
        activityMap.set(clientId, { sig: posSignature, movedAt, timer });
      }

      const showLabel = Boolean(state.isTyping) || now - movedAt < LABEL_VISIBLE_MS;
      const isTopLine = cursorLine === 1;
      const isFlashing = flashSet.has(clientId);
      const contrastText = getContrastTextColor(userColor);
      const selectionBg = hexToRgba(userColor, 0.25);
      const escapedName = escapeCssString(userName);

      cssRules.push(`
.yRemoteSelection-${clientId} {
  background-color: ${selectionBg};
}
.yRemoteSelectionHead-${clientId} {
  border-left-color: ${userColor};
  color: ${userColor};
  ${isFlashing ? 'animation: yjs-cursor-flash 0.4s ease 3;' : ''}
}
.yRemoteSelectionHead-${clientId}::after {
  content: "${escapedName}";
  background-color: ${userColor};
  color: ${contrastText};
  ${isTopLine ? 'top: 1.35em; border-radius: 0 4px 4px 4px;' : ''}
  ${showLabel ? 'opacity: 1;' : ''}
}`);
    });

    if (styleElRef.current) {
      styleElRef.current.textContent = cssRules.join('\n');
    }

    const collaboratorsList = Array.from(groupedByUser.values());
    const collaboratorsObj = {};
    for (const collab of collaboratorsList) {
      collaboratorsObj[collab.userId] = collab;
    }

    useAwarenessStore.getState().syncFromAwareness(collaboratorsList, collaboratorsObj);
  }, [awareness, ydoc]);

  // Create/clean up dynamic <style> tag and awareness change subscription
  useEffect(() => {
    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-devdynamics-cursors', 'true');
    document.head.appendChild(styleEl);
    styleElRef.current = styleEl;

    const activityMap = cursorActivityRef.current;

    if (awareness) {
      awareness.on('change', rebuildStylesAndStore);
      rebuildStylesAndStore();
    }

    return () => {
      if (awareness) {
        awareness.off('change', rebuildStylesAndStore);
      }
      for (const entry of activityMap.values()) {
        if (entry.timer) clearTimeout(entry.timer);
      }
      activityMap.clear();
      styleEl.remove();
      styleElRef.current = null;
      useAwarenessStore.getState().resetAwareness();
    };
  }, [awareness, rebuildStylesAndStore]);

  // Re-evaluate cursor flash styling and active-file filter without resetting awareness state
  useEffect(() => {
    rebuildStylesAndStore();
  }, [flashingIds, activeFileId, rebuildStylesAndStore]);

  // Publish activeFileId, cursor/selection, typing status, and throttled viewport
  useEffect(() => {
    if (!awareness || !ydoc || !activeFileId) return undefined;

    awareness.setLocalStateField('activeFileId', activeFileId);

    let typingTimer = null;
    const handleDocUpdate = (_update, origin) => {
      // Only local edits (origin is MonacoBinding, not WebsocketProvider or persistence)
      if (origin === provider || origin === 'persistence') return;

      awareness.setLocalStateField('isTyping', true);
      if (typingTimer) clearTimeout(typingTimer);
      typingTimer = setTimeout(() => {
        awareness.setLocalStateField('isTyping', false);
      }, TYPING_IDLE_MS);
    };

    ydoc.on('update', handleDocUpdate);

    if (!editorReady || !editor) {
      return () => {
        if (typingTimer) clearTimeout(typingTimer);
        ydoc.off('update', handleDocUpdate);
        awareness.setLocalStateField('isTyping', false);
      };
    }

    const cursorDisposable = editor.onDidChangeCursorSelection((event) => {
      const sel = event.selection;
      const pos = editor.getPosition();

      awareness.setLocalStateField(
        'cursor',
        pos
          ? {
              fileId: activeFileId,
              line: pos.lineNumber,
              column: pos.column,
            }
          : null
      );

      // Preserve y-monaco's RelativePosition anchor & head so remote cursor/selection rendering stays intact
      queueMicrotask(() => {
        const current = awareness.getLocalState()?.selection;
        awareness.setLocalStateField('selection', {
          ...(current?.anchor && current?.head
            ? { anchor: current.anchor, head: current.head }
            : {}),
          fileId: activeFileId,
          startLine: sel.startLineNumber,
          startColumn: sel.startColumn,
          endLine: sel.endLineNumber,
          endColumn: sel.endColumn,
        });
      });
    });

    let lastViewportEmit = 0;
    let viewportTrailTimer = null;

    const emitViewport = () => {
      const visible = editor.getVisibleRanges();
      const topLine = visible?.[0]?.startLineNumber || 1;
      awareness.setLocalStateField('viewport', {
        fileId: activeFileId,
        topLine,
      });
      lastViewportEmit = Date.now();
    };

    emitViewport();

    const scrollDisposable = editor.onDidScrollChange((e) => {
      if (!e.scrollTopChanged) return;
      const elapsed = Date.now() - lastViewportEmit;
      if (elapsed >= VIEWPORT_THROTTLE_MS) {
        if (viewportTrailTimer) {
          clearTimeout(viewportTrailTimer);
          viewportTrailTimer = null;
        }
        emitViewport();
      } else if (!viewportTrailTimer) {
        viewportTrailTimer = setTimeout(() => {
          viewportTrailTimer = null;
          emitViewport();
        }, VIEWPORT_THROTTLE_MS - elapsed);
      }
    });

    return () => {
      if (typingTimer) clearTimeout(typingTimer);
      if (viewportTrailTimer) clearTimeout(viewportTrailTimer);
      ydoc.off('update', handleDocUpdate);
      cursorDisposable.dispose();
      scrollDisposable.dispose();
      awareness.setLocalStateField('isTyping', false);
    };
  }, [awareness, ydoc, provider, editor, editorReady, activeFileId]);
}

