import { useCallback, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import * as debugEngine from '../debug/debugEngine.js';
import { clearDebugDecorations, renderStepDecorations } from '../debug/editorDebugBridge.js';
import { runInDebugSandbox, sha256Hex } from '../debug/sandboxHost.js';
import { debugService } from '../services/debug.service.js';
import { getSocket } from '../services/socket.js';
import { useAIStore } from '../store/aiStore.js';
import { useAuthStore } from '../store/authStore.js';
import { useDebugStore } from '../store/debugStore.js';
import { useFileStore } from '../store/fileStore.js';
import { useRoomStore } from '../store/roomStore.js';
import { useRunStore } from '../store/runStore.js';

const REASON_MESSAGES = {
  stopped: 'Debug session stopped',
  replaced: 'Debug session replaced by a new recording',
  expired: 'Debug session expired due to inactivity',
  'controller-left': 'Debug session ended because the controller left',
  kicked: 'Debug session ended because the controller was removed',
  'room-deleted': 'Debug session ended because the room was deleted',
};

/**
 * Manages shared debug sessions, trace recording/downloading, Socket.IO state sync,
 * controller handover, and Monaco step decorations.
 */
export function useDebug(roomId, ydoc, { onOpenDebugger, onOpenAI } = {}) {
  const user = useAuthStore((state) => state.user);
  const currentUserId = user?._id || user?.id;
  const socketStatus = useRoomStore((state) => state.socketStatus);
  const hasSocket = socketStatus !== 'disconnected';

  const session = useDebugStore((state) => state.session);
  const trace = useDebugStore((state) => state.trace);
  const step = useDebugStore((state) => state.step);
  const selectedFrame = useDebugStore((state) => state.selectedFrame);
  const followController = useDebugStore((state) => state.followController);
  const inlineValues = useDebugStore((state) => state.inlineValues);
  const breakpoints = useDebugStore((state) => state.breakpoints);

  const files = useFileStore((state) => state.files);
  const activeFileId = useFileStore((state) => state.activeFileId);
  const openFile = useFileStore((state) => state.openFile);

  const abortRef = useRef(null);
  const isController = Boolean(session && session.controllerUserId === currentUserId);

  const loadSessionAndTrace = useCallback(async () => {
    if (!roomId) return;
    try {
      const activeSession = await debugService.getSession(roomId);
      if (!activeSession) {
        useDebugStore.getState().clearSession();
        clearDebugDecorations();
        return;
      }
      const existingTrace = useDebugStore.getState().trace;
      const existingSession = useDebugStore.getState().session;
      if (existingSession?.sessionId === activeSession.sessionId && existingTrace) {
        useDebugStore.getState().updateSessionMeta(activeSession);
        useDebugStore.getState().setStep(activeSession.step || 0);
        return;
      }
      const fetchedTrace = await debugService.getTrace(roomId, activeSession.sessionId);
      useDebugStore
        .getState()
        .setSessionAndTrace(activeSession, fetchedTrace, activeSession.step || 0);
    } catch {
      // ignore transient fetch errors
    }
  }, [roomId]);

  useEffect(() => {
    if (!roomId) return undefined;
    loadSessionAndTrace();
    return () => {
      abortRef.current?.abort();
      clearDebugDecorations();
      useDebugStore.getState().resetDebugState();
    };
  }, [roomId, loadSessionAndTrace]);

  useEffect(() => {
    if (!roomId || !hasSocket) return undefined;
    const socket = getSocket();
    if (!socket) return undefined;

    const handleConnect = () => {
      loadSessionAndTrace();
    };

    const handleStarted = async ({ session: newSession }) => {
      if (!newSession || newSession.roomId !== roomId) return;
      try {
        const fetchedTrace = await debugService.getTrace(roomId, newSession.sessionId);
        let startStep = newSession.step || 0;
        const isSelfController = newSession.controllerUserId === currentUserId;
        if (isSelfController) {
          startStep = debugEngine.initialStep(
            fetchedTrace,
            useDebugStore.getState().breakpoints
          );
          if (startStep !== 0) {
            socket.emit('debug:position', {
              roomId,
              sessionId: newSession.sessionId,
              step: startStep,
            });
          }
        }
        useDebugStore.getState().setSessionAndTrace(newSession, fetchedTrace, startStep);
        onOpenDebugger?.();
      } catch {
        toast.error('Failed to download debug trace');
      }
    };

    const handleState = ({ sessionId, step: nextStep }) => {
      const store = useDebugStore.getState();
      if (store.session?.sessionId !== sessionId) return;
      store.updateSessionMeta({ ...store.session, step: nextStep });
      if (store.followController) {
        store.setStep(nextStep);
      }
    };

    const handleController = ({ sessionId, controller }) => {
      const store = useDebugStore.getState();
      if (store.session?.sessionId !== sessionId) return;
      store.updateSessionMeta({
        ...store.session,
        controllerUserId: controller.id,
        startedBy: controller,
      });
      store.setControlRequest(null);
      toast(`${controller.name} is now controlling the debugger`);
    };

    const handleEnded = ({ sessionId, reason }) => {
      const store = useDebugStore.getState();
      if (store.session?.sessionId !== sessionId) return;
      store.clearSession();
      clearDebugDecorations();
      if (reason !== 'replaced') {
        toast(REASON_MESSAGES[reason] || 'Debug session ended');
      }
    };

    const handleControlRequested = (payload) => {
      useDebugStore.getState().setControlRequest(payload);
    };

    socket.on('connect', handleConnect);
    socket.on('debug:started', handleStarted);
    socket.on('debug:state', handleState);
    socket.on('debug:controller', handleController);
    socket.on('debug:ended', handleEnded);
    socket.on('debug:control-requested', handleControlRequested);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('debug:started', handleStarted);
      socket.off('debug:state', handleState);
      socket.off('debug:controller', handleController);
      socket.off('debug:ended', handleEnded);
      socket.off('debug:control-requested', handleControlRequested);
    };
  }, [roomId, hasSocket, currentUserId, loadSessionAndTrace, onOpenDebugger]);

  // Render Monaco step line decorations & open target file when step/frame changes
  useEffect(() => {
    if (!trace || !session) {
      clearDebugDecorations();
      return;
    }
    const currStep = trace.steps?.[step];
    if (!currStep) return;

    const frame = currStep.st?.[selectedFrame] || currStep.st?.[0];
    const fileIdx = frame ? frame.f : currStep.f;
    const line = frame ? frame.l : currStep.l;
    const targetFileId = trace.files?.[fileIdx]?.fileId || null;

    if (
      targetFileId &&
      targetFileId !== activeFileId &&
      (followController || selectedFrame > 0) &&
      files.some((f) => f._id === targetFileId && f.type === 'file')
    ) {
      openFile(targetFileId);
    }

    let inlineText = '';
    if (inlineValues && frame?.vars?.length) {
      inlineText = frame.vars
        .slice(0, 4)
        .map((v) => `${v.n}=${v.v}`)
        .join(', ');
    }

    const isException = currStep.ev === 'end' && trace.status === 'exception';
    renderStepDecorations({
      activeFileId,
      targetFileId,
      line,
      isException,
      inlineText,
    });
  }, [
    trace,
    session,
    step,
    selectedFrame,
    followController,
    inlineValues,
    activeFileId,
    files,
    openFile,
  ]);

  // Detect stale code if live Yjs file contents differ from trace hashes
  useEffect(() => {
    if (!trace || !ydoc) {
      useDebugStore.getState().setIsCodeStale(false);
      return undefined;
    }

    let cancelled = false;
    const checkHashes = async () => {
      for (const tf of trace.files || []) {
        const yText = ydoc.getText(`file:${tf.fileId}`);
        const h = await sha256Hex(yText.toString());
        if (cancelled) return;
        if (h !== tf.hash) {
          useDebugStore.getState().setIsCodeStale(true);
          return;
        }
      }
      if (!cancelled) useDebugStore.getState().setIsCodeStale(false);
    };

    checkHashes();
    const timer = setInterval(checkHashes, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [trace, ydoc]);

  const emitPosition = useCallback(
    (nextStep) => {
      const store = useDebugStore.getState();
      if (!store.session || store.session.controllerUserId !== currentUserId) return;
      store.setStep(nextStep);
      store.updateSessionMeta({ ...store.session, step: nextStep });
      getSocket()?.emit('debug:position', {
        roomId,
        sessionId: store.session.sessionId,
        step: nextStep,
      });
    },
    [roomId, currentUserId]
  );

  const recordAndStart = useCallback(async () => {
    const activeFile = files.find((f) => f._id === activeFileId && f.type === 'file');
    if (!activeFile || !ydoc) {
      toast.error('Open a JavaScript or Python file to debug');
      return;
    }
    if (activeFile.language !== 'javascript' && activeFile.language !== 'python') {
      toast.error('Debugging supports JavaScript and Python. Use Run for other languages.');
      return;
    }

    onOpenDebugger?.();
    const store = useDebugStore.getState();
    store.setRecording(true, 'Preparing sandbox...');

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const projectFiles = await Promise.all(
        files
          .filter((f) => f.type === 'file')
          .map(async (f) => {
            const content = ydoc.getText(`file:${f._id}`).toString();
            const hash = await sha256Hex(content);
            return { fileId: f._id, path: f.path, content, hash };
          })
      );

      const stdin = useRunStore.getState().getStdinForRoom(roomId);
      const recordedTrace = await runInDebugSandbox({
        language: activeFile.language,
        files: projectFiles,
        entryFileId: activeFile._id,
        entryPath: activeFile.path,
        stdin,
        signal: controller.signal,
        onProgress: (msg) => useDebugStore.getState().setRecording(true, msg),
      });

      if (recordedTrace.status === 'syntax_error') {
        const line = recordedTrace.exception?.l || 1;
        const msg = recordedTrace.exception?.message || 'Syntax error';
        useDebugStore.getState().setRecordError(`SyntaxError (line ${line}): ${msg}`);
        return;
      }

      if (recordedTrace.status === 'time_limit') {
        useDebugStore
          .getState()
          .setRecordError(recordedTrace.stderr || 'Execution exceeded time limit');
        return;
      }

      useDebugStore.getState().setRecording(true, 'Uploading trace...');
      await debugService.uploadSession(roomId, recordedTrace);
    } catch (error) {
      const msg = error?.response?.data?.message || error?.message || 'Failed to start debugger';
      useDebugStore.getState().setRecordError(msg);
      toast.error(msg);
    }
  }, [roomId, files, activeFileId, ydoc, onOpenDebugger]);

  const startOrContinue = useCallback(() => {
    const store = useDebugStore.getState();
    if (store.session && store.trace) {
      if (!isController) return;
      emitPosition(debugEngine.continueForward(store.trace, store.step, breakpoints));
    } else {
      recordAndStart();
    }
  }, [isController, emitPosition, breakpoints, recordAndStart]);

  const stepOver = useCallback(() => {
    if (!isController || !trace) return;
    emitPosition(debugEngine.stepOver(trace, step));
  }, [isController, trace, step, emitPosition]);

  const stepInto = useCallback(() => {
    if (!isController || !trace) return;
    emitPosition(debugEngine.stepInto(trace, step));
  }, [isController, trace, step, emitPosition]);

  const stepOut = useCallback(() => {
    if (!isController || !trace) return;
    emitPosition(debugEngine.stepOut(trace, step));
  }, [isController, trace, step, emitPosition]);

  const stepBack = useCallback(() => {
    if (!isController || !trace) return;
    emitPosition(debugEngine.stepBack(trace, step));
  }, [isController, trace, step, emitPosition]);

  const reverseContinue = useCallback(() => {
    if (!isController || !trace) return;
    emitPosition(debugEngine.reverseContinue(trace, step, breakpoints));
  }, [isController, trace, step, breakpoints, emitPosition]);

  const scrubToStep = useCallback(
    (targetStep) => {
      if (!trace) return;
      if (isController) {
        emitPosition(targetStep);
      } else {
        useDebugStore.getState().setFollowController(false);
        useDebugStore.getState().setStep(targetStep);
      }
    },
    [trace, isController, emitPosition]
  );

  const stopDebug = useCallback(async () => {
    try {
      await debugService.stopSession(roomId);
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to stop debugger');
    }
  }, [roomId]);

  const handoverControl = useCallback(
    (toUserId) => {
      if (!session) return;
      getSocket()?.emit(
        'debug:handover',
        { roomId, sessionId: session.sessionId, toUserId },
        (ack) => {
          if (!ack?.ok) toast.error(ack?.message || 'Handover failed');
        }
      );
    },
    [roomId, session]
  );

  const requestControl = useCallback(() => {
    if (!session) return;
    getSocket()?.emit(
      'debug:request-control',
      { roomId, sessionId: session.sessionId },
      (ack) => {
        if (ack?.ok) toast.success('Control request sent');
        else toast.error(ack?.message || 'Request failed');
      }
    );
  }, [roomId, session]);

  const takeControl = useCallback(() => {
    if (!session) return;
    getSocket()?.emit(
      'debug:take-control',
      { roomId, sessionId: session.sessionId },
      (ack) => {
        if (!ack?.ok) toast.error(ack?.message || 'Takeover failed');
      }
    );
  }, [roomId, session]);

  const askAIAboutState = useCallback(() => {
    if (!session) return;
    useAIStore.getState().triggerQuickActionFromEditor({
      action: 'fix',
      question: 'Explain what is happening at this point and point out any bug.',
      currentFileId: activeFileId,
      includeLastRun: false,
      includeDebugState: {
        sessionId: session.sessionId,
        step,
      },
    });
    onOpenAI?.();
  }, [session, step, activeFileId, onOpenAI]);

  return {
    session,
    trace,
    step,
    isController,
    startOrContinue,
    restartDebug: recordAndStart,
    stopDebug,
    stepOver,
    stepInto,
    stepOut,
    stepBack,
    reverseContinue,
    scrubToStep,
    handoverControl,
    requestControl,
    takeControl,
    askAIAboutState,
  };
}
