import { useCallback, useEffect } from 'react';
import * as Y from 'yjs';
import { useAuthStore } from '../store/authStore.js';
import { useDebugStore } from '../store/debugStore.js';
import { useFileStore } from '../store/fileStore.js';
import { renderBreakpointDecorations } from '../debug/editorDebugBridge.js';

function encodeUint8Base64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function decodeBase64Uint8(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function offsetToLine(text, offset) {
  let line = 1;
  const max = Math.min(offset, text.length);
  for (let i = 0; i < max; i++) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function lineToStartOffset(text, targetLine) {
  if (targetLine <= 1) return 0;
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
      if (line === targetLine) return i + 1;
    }
  }
  return text.length;
}

/**
 * Syncs collaborative breakpoints stored in Yjs Y.Map("breakpoints") using RelativePositions
 * so breakpoints track code edits above them.
 *
 * @param {Y.Doc|null} ydoc
 * @param {boolean} isViewer
 */
export function useBreakpoints(ydoc, isViewer) {
  const user = useAuthStore((state) => state.user);
  const userId = user?._id || user?.id || '';
  const files = useFileStore((state) => state.files);
  const activeFileId = useFileStore((state) => state.activeFileId);
  const breakpoints = useDebugStore((state) => state.breakpoints);
  const setBreakpoints = useDebugStore((state) => state.setBreakpoints);

  const recomputeBreakpoints = useCallback(() => {
    if (!ydoc) return;
    const bpMap = ydoc.getMap('breakpoints');
    const fileIds = new Set(files.filter((f) => f.type === 'file').map((f) => f._id));
    const resolved = [];

    for (const [id, entry] of bpMap.entries()) {
      if (!entry || !entry.fileId || !fileIds.has(entry.fileId) || !entry.pos) {
        continue;
      }
      try {
        const yText = ydoc.getText(`file:${entry.fileId}`);
        const relPos = Y.decodeRelativePosition(decodeBase64Uint8(entry.pos));
        const absPos = Y.createAbsolutePositionFromRelativePosition(relPos, ydoc);
        if (!absPos) continue;
        const line = offsetToLine(yText.toString(), absPos.index);
        resolved.push({
          id,
          fileId: entry.fileId,
          line,
          enabled: entry.enabled !== false,
          createdBy: entry.createdBy || '',
        });
      } catch {
        // ignore corrupt entry
      }
    }

    resolved.sort((a, b) => a.fileId.localeCompare(b.fileId) || a.line - b.line);
    setBreakpoints(resolved);
  }, [ydoc, files, setBreakpoints]);

  useEffect(() => {
    if (!ydoc) return undefined;
    const bpMap = ydoc.getMap('breakpoints');
    recomputeBreakpoints();

    const handleChange = () => recomputeBreakpoints();
    bpMap.observe(handleChange);
    ydoc.on('afterTransaction', handleChange);

    return () => {
      bpMap.unobserve(handleChange);
      ydoc.off('afterTransaction', handleChange);
    };
  }, [ydoc, recomputeBreakpoints]);

  useEffect(() => {
    if (activeFileId) {
      renderBreakpointDecorations(activeFileId, breakpoints);
    }
  }, [activeFileId, breakpoints]);

  const toggleBreakpoint = useCallback(
    (fileId, lineNumber) => {
      if (!ydoc || isViewer || !fileId || !lineNumber) return;
      const bpMap = ydoc.getMap('breakpoints');
      const currentBps = useDebugStore.getState().breakpoints;
      const onLine = currentBps.filter((b) => b.fileId === fileId && b.line === lineNumber);

      ydoc.transact(() => {
        if (onLine.length > 0) {
          for (const b of onLine) {
            bpMap.delete(b.id);
          }
          return;
        }
        const yText = ydoc.getText(`file:${fileId}`);
        const offset = lineToStartOffset(yText.toString(), lineNumber);
        const relPos = Y.createRelativePositionFromTypeIndex(yText, offset);
        const encoded = encodeUint8Base64(Y.encodeRelativePosition(relPos));
        const id = crypto.randomUUID();
        bpMap.set(id, {
          fileId,
          pos: encoded,
          createdBy: userId,
          enabled: true,
        });
      }, 'breakpoint-toggle');
    },
    [ydoc, isViewer, userId]
  );

  const toggleBreakpointEnabled = useCallback(
    (bpId) => {
      if (!ydoc || isViewer) return;
      const bpMap = ydoc.getMap('breakpoints');
      const existing = bpMap.get(bpId);
      if (!existing) return;
      bpMap.set(bpId, { ...existing, enabled: existing.enabled === false });
    },
    [ydoc, isViewer]
  );

  const removeBreakpoint = useCallback(
    (bpId) => {
      if (!ydoc || isViewer) return;
      ydoc.getMap('breakpoints').delete(bpId);
    },
    [ydoc, isViewer]
  );

  const clearAllBreakpoints = useCallback(() => {
    if (!ydoc || isViewer) return;
    const bpMap = ydoc.getMap('breakpoints');
    ydoc.transact(() => {
      for (const key of [...bpMap.keys()]) {
        bpMap.delete(key);
      }
    }, 'breakpoint-clear');
  }, [ydoc, isViewer]);

  return {
    breakpoints,
    toggleBreakpoint,
    toggleBreakpointEnabled,
    removeBreakpoint,
    clearAllBreakpoints,
  };
}
