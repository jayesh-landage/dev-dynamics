import { useCallback, useEffect } from 'react';
import toast from 'react-hot-toast';
import { runInPlainSandbox } from '../debug/sandboxHost.js';
import { runService } from '../services/run.service.js';
import { getSocket } from '../services/socket.js';
import { useAuthStore } from '../store/authStore.js';
import { useFileStore } from '../store/fileStore.js';
import { useRoomStore } from '../store/roomStore.js';
import { useRunStore } from '../store/runStore.js';
import { getActiveEditorInstance } from '../utils/editorBridge.js';

const SUPPORTED_BROWSER_LANGUAGES = new Set(['javascript', 'python']);

/**
 * Manages browser-sandboxed code execution, Socket.IO run lifecycle events, and run history.
 * @param {string} roomId
 * @param {{ ydoc?: import('yjs').Doc | null, onOpenOutput?: () => void }} [options]
 */
export function useRun(roomId, { ydoc, onOpenOutput } = {}) {
  const user = useAuthStore((state) => state.user);
  const currentUserId = user?._id || user?.id;
  const socketStatus = useRoomStore((state) => state.socketStatus);
  const hasSocket = socketStatus !== 'disconnected';

  const currentRun = useRunStore((state) => state.currentRun);
  const isTriggering = useRunStore((state) => state.isTriggering);

  useEffect(() => {
    if (!roomId) return undefined;
    useRunStore.getState().fetchHistory(roomId);

    return () => {
      useRunStore.getState().resetRunState();
    };
  }, [roomId]);

  useEffect(() => {
    if (!roomId || !hasSocket) return undefined;
    const socket = getSocket();
    if (!socket) return undefined;

    const store = useRunStore.getState();

    const handleConnect = () => {
      store.fetchHistory(roomId);
    };
    const handleRunStarted = (payload) => {
      if (payload?.roomId === roomId) {
        store.applyRunStarted(payload, currentUserId);
      }
    };
    const handleRunResult = (payload) => {
      if (payload?.roomId === roomId) {
        store.applyRunResult(payload, currentUserId);
      }
    };

    socket.on('connect', handleConnect);
    socket.on('run:started', handleRunStarted);
    socket.on('run:result', handleRunResult);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('run:started', handleRunStarted);
      socket.off('run:result', handleRunResult);
    };
  }, [roomId, hasSocket, currentUserId]);

  const executeActiveFile = useCallback(async () => {
    const fileStore = useFileStore.getState();
    const runStore = useRunStore.getState();
    const activeFile = fileStore.files.find(
      (f) => f._id === fileStore.activeFileId && f.type === 'file'
    );

    if (!activeFile) {
      toast.error('Open a file in the editor first');
      return;
    }

    if (!SUPPORTED_BROWSER_LANGUAGES.has(activeFile.language)) {
      toast.error(
        'Browser run supports JavaScript and Python. Other languages need a code execution server.'
      );
      return;
    }

    if (runStore.isTriggering) return;

    const stdin = runStore.getStdinForRoom(roomId);
    const shared = runStore.shareOutput;

    const projectFiles = fileStore.files
      .filter((f) => f.type === 'file')
      .map((f) => {
        let content = ydoc ? ydoc.getText(`file:${f._id}`).toString() : '';
        if (!content && f._id === activeFile._id) {
          content = getActiveEditorInstance()?.editor?.getValue() || '';
        }
        return { path: f.path, content };
      });

    runStore.setTriggering(true);
    runStore.setBottomTab('output');
    onOpenOutput?.();

    const localRunId = `local-${Date.now()}`;
    useRunStore.setState({
      activityNotice: null,
      currentRun: {
        _id: localRunId,
        roomId,
        userId: currentUserId,
        user: user ? { id: currentUserId, name: user.name, color: user.color } : null,
        entryFile: activeFile.path,
        language: activeFile.language,
        shared,
        source: 'browser',
        status: 'running',
        stdout: '',
        stderr: '',
        compileOutput: '',
        createdAt: new Date().toISOString(),
      },
    });

    const socket = getSocket();
    if (socket?.connected) {
      socket.emit('run:start', {
        roomId,
        fileId: activeFile._id,
        language: activeFile.language,
        shared,
      });
    }

    try {
      const execResult = await runInPlainSandbox({
        language: activeFile.language,
        files: projectFiles,
        entryPath: activeFile.path,
        stdin,
      });

      const savedRun = await runService.recordRun(roomId, {
        fileId: activeFile._id,
        language: activeFile.language,
        stdin,
        shared,
        status: execResult.status,
        stdout: execResult.stdout,
        stderr: execResult.stderr,
        truncated: execResult.truncated,
        exitCode: execResult.exitCode,
        timeMs: execResult.timeMs,
      });

      useRunStore.getState().applyRunResult(
        { roomId, runId: savedRun._id, run: savedRun },
        currentUserId
      );
    } catch (error) {
      const message = error.response?.data?.message || error.message || 'Failed to run code';
      toast.error(message);
      useRunStore.setState((state) => ({
        currentRun:
          state.currentRun?._id === localRunId
            ? { ...state.currentRun, status: 'error', stderr: message }
            : state.currentRun,
      }));
    } finally {
      useRunStore.getState().setTriggering(false);
    }
  }, [roomId, ydoc, currentUserId, user, onOpenOutput]);

  const shareErrorInChat = useCallback(
    (errorText, language = 'plaintext') => {
      const socket = getSocket();
      if (!socket?.connected) {
        toast.error('Connect to chat before sharing');
        return;
      }
      const trimmed = String(errorText || '').trim().slice(0, 4000);
      if (!trimmed) return;

      const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      socket.emit(
        'chat:send',
        { roomId, text: trimmed, type: 'code', language, tempId },
        (ack) => {
          if (ack?.ok) {
            toast.success('Error shared in chat');
          } else {
            toast.error(ack?.error || 'Failed to share error');
          }
        }
      );
    },
    [roomId]
  );

  const isRunning =
    isTriggering || currentRun?.status === 'queued' || currentRun?.status === 'running';

  return {
    isRunning,
    executeActiveFile,
    shareErrorInChat,
  };
}
