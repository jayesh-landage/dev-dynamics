import Editor from '@monaco-editor/react';
import { FileCode2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { MonacoBinding } from 'y-monaco';
import { useAwareness } from '../../hooks/useAwareness.js';
import { useYjs } from '../../hooks/useYjs.js';
import { useAwarenessStore } from '../../store/awarenessStore.js';
import { useAIStore } from '../../store/aiStore.js';
import { useEditorStore } from '../../store/editorStore.js';
import { useFileStore } from '../../store/fileStore.js';
import { useRoomStore } from '../../store/roomStore.js';
import { useThemeStore } from '../../store/themeStore.js';
import { registerEditorBridge } from '../../utils/editorBridge.js';
import { getMonacoLanguage } from '../../utils/monacoLanguages.js';
import { registerCustomMonacoThemes, resolveMonacoTheme } from '../../utils/monacoThemes.js';
import { Spinner } from '../ui/Spinner.jsx';
import { EditorTabs } from './EditorTabs.jsx';
import { EditorToolbar } from './EditorToolbar.jsx';
import { FollowingBanner } from './FollowingBanner.jsx';
import { TypingIndicator } from './TypingIndicator.jsx';
import { ViewOnlyBanner } from './ViewOnlyBanner.jsx';

export function EditorPane({
  room,
  onRun,
  isRunning,
  onDebug,
  isDebugRecording,
  isConnected,
  onYdocReady,
  onToggleBreakpoint,
}) {
  const roomId = room.roomId;
  const isViewer = room.myRole === 'viewer';
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;
  const onToggleBreakpointRef = useRef(onToggleBreakpoint);
  onToggleBreakpointRef.current = onToggleBreakpoint;

  const {
    theme,
    matchAppTheme,
    fontSize,
    fontFamily,
    fontLigatures,
    lineHeight,
    tabSize,
    insertSpaces,
    minimap,
    wordWrap,
    bracketPairColorization,
    smoothCursor,
    renderWhitespace,
    formatOnPaste,
    lineNumbers,
  } = useEditorStore();
  const appResolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const effectiveTheme = resolveMonacoTheme({ theme, matchAppTheme, appResolvedTheme });
  const { ydoc, provider, awareness, status, synced, isSaving } = useYjs(roomId);

  useEffect(() => {
    onYdocReady?.(ydoc || null);
    return () => onYdocReady?.(null);
  }, [ydoc, onYdocReady]);
  const onlineUsers = useRoomStore((state) => state.onlineUsers);

  const files = useFileStore((state) => state.files);
  const isLoadingFiles = useFileStore((state) => state.isLoading);
  const openTabIds = useFileStore((state) => state.openTabIds);
  const activeFileId = useFileStore((state) => state.activeFileId);
  const openFile = useFileStore((state) => state.openFile);

  const followingUser = useAwarenessStore((state) => state.followingUser);
  const collaboratorsByUserId = useAwarenessStore((state) => state.collaboratorsByUserId);
  const jumpRequest = useAwarenessStore((state) => state.jumpRequest);
  const stopFollowing = useAwarenessStore((state) => state.stopFollowing);

  const [editorReady, setEditorReady] = useState(false);
  const [hasInitialSync, setHasInitialSync] = useState(false);
  const [isBound, setIsBound] = useState(false);

  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const tabSessionsRef = useRef(new Map()); // Map<fileId, { model, binding }>
  const isProgrammaticScrollRef = useRef(false);
  const programmaticScrollTimerRef = useRef(null);

  const activeFile = useMemo(
    () => files.find((f) => f._id === activeFileId && f.type === 'file') || null,
    [files, activeFileId]
  );

  useAwareness({
    awareness,
    ydoc,
    provider,
    editor: editorRef.current,
    editorReady,
    activeFileId: activeFile?._id || null,
  });

  useEffect(() => {
    setHasInitialSync(false);
  }, [roomId, ydoc]);

  useEffect(() => {
    if (synced) {
      setHasInitialSync(true);
    }
  }, [synced]);

  // Dispose all tab models/bindings when Y.Doc / awareness session resets or on unmount
  useEffect(() => {
    const sessions = tabSessionsRef.current;
    return () => {
      for (const session of sessions.values()) {
        session.binding.destroy();
        session.model.dispose();
      }
      sessions.clear();
      setIsBound(false);
    };
  }, [ydoc, awareness]);

  // Sync open tabs to Monaco models + Yjs MonacoBindings (preserves per-tab undo history)
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const sessions = tabSessionsRef.current;

    if (!editorReady || !editor || !monaco || !ydoc || !awareness || !hasInitialSync) {
      setIsBound(false);
      return;
    }

    const openSet = new Set(openTabIds);
    for (const [fileId, session] of sessions.entries()) {
      if (!openSet.has(fileId)) {
        session.binding.destroy();
        session.model.dispose();
        sessions.delete(fileId);
      }
    }

    if (!activeFile) {
      setIsBound(true);
      return;
    }

    let session = sessions.get(activeFile._id);
    if (!session) {
      const uri = monaco.Uri.parse(`file:///${activeFile._id}`);
      const model =
        monaco.editor.getModel(uri) ||
        monaco.editor.createModel('', getMonacoLanguage(activeFile.language), uri);
      const yText = ydoc.getText(`file:${activeFile._id}`);
      const binding = new MonacoBinding(yText, model, new Set([editor]), awareness);
      session = { model, binding };
      sessions.set(activeFile._id, session);
    }

    if (editor.getModel() !== session.model) {
      isProgrammaticScrollRef.current = true;
      editor.setModel(session.model);
      if (programmaticScrollTimerRef.current) clearTimeout(programmaticScrollTimerRef.current);
      programmaticScrollTimerRef.current = setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 350);
    }

    monaco.editor.setModelLanguage(session.model, getMonacoLanguage(activeFile.language));
    setIsBound(true);
  }, [editorReady, ydoc, awareness, hasInitialSync, openTabIds, activeFile]);

  // Register Monaco editor bridge for chat code-sharing and snippet insertion
  useEffect(() => {
    registerEditorBridge({
      getShareableCode: () => {
        const editor = editorRef.current;
        const model = editor?.getModel();
        if (!editor || !model || !activeFile) return null;

        const selection = editor.getSelection();
        const selectedText =
          selection && !selection.isEmpty() ? model.getValueInRange(selection) : '';
        const text = selectedText || model.getValue();

        if (!text.trim()) {
          return { error: 'Editor is empty — nothing to share.' };
        }
        if (text.length > 4000) {
          return {
            error: 'Selected code exceeds the 4000-character chat limit. Select a smaller block.',
          };
        }

        return {
          text,
          language: activeFile.language || 'plaintext',
          fileName: activeFile.name,
          isSelection: Boolean(selectedText),
        };
      },
      insertCode: (snippet) => {
        const editor = editorRef.current;
        if (!editor || isViewer) return false;
        const model = editor.getModel();
        if (!model) return false;

        const selection = editor.getSelection() || model.getFullModelRange();
        editor.executeEdits('chat-insert', [
          {
            range: selection,
            text: snippet,
            forceMoveMarkers: true,
          },
        ]);
        editor.focus();
        return true;
      },
      revealLine: (lineNumber) => {
        const editor = editorRef.current;
        const monaco = monacoRef.current;
        if (!editor || !lineNumber) return false;
        editor.revealLineInCenter(lineNumber, monaco?.editor?.ScrollType?.Smooth ?? 0);
        editor.setPosition({ lineNumber, column: 1 });
        editor.focus();
        return true;
      },
      getEditorInstance: () => {
        if (!editorRef.current || !monacoRef.current) return null;
        return { editor: editorRef.current, monaco: monacoRef.current };
      },
      getSelectionRange: () => {
        const editor = editorRef.current;
        if (!editor) return null;
        const sel = editor.getSelection();
        if (!sel || sel.isEmpty()) return null;
        return { startLine: sel.startLineNumber, endLine: sel.endLineNumber };
      },
      highlightRange: (startLine, endLine) => {
        const editor = editorRef.current;
        const monaco = monacoRef.current;
        if (!editor || !monaco || !startLine) return false;
        const model = editor.getModel();
        if (!model) return false;
        const clampedStart = Math.max(1, Math.min(startLine, model.getLineCount()));
        const clampedEnd = Math.max(clampedStart, Math.min(endLine || clampedStart, model.getLineCount()));
        editor.revealLineInCenter(clampedStart, monaco.editor.ScrollType.Smooth);
        const ids = editor.deltaDecorations(
          [],
          [
            {
              range: new monaco.Range(clampedStart, 1, clampedEnd, 1),
              options: {
                isWholeLine: true,
                className: 'ai-citation-highlight',
              },
            },
          ]
        );
        setTimeout(() => {
          editorRef.current?.deltaDecorations(ids, []);
        }, 2000);
        return true;
      },
    });

    return () => registerEditorBridge(null);
  }, [activeFile, editorReady, isViewer]);

  // Reflect live role transitions (editor <-> viewer) immediately
  useEffect(() => {
    if (editorRef.current) {
      editorRef.current.updateOptions({ readOnly: isViewer });
    }
  }, [isViewer]);

  // Jump to collaborator's cursor when an avatar chip is clicked
  useEffect(() => {
    if (!jumpRequest) return;

    if (jumpRequest.fileId && activeFile?._id !== jumpRequest.fileId) {
      openFile(jumpRequest.fileId);
    }

    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (editor && jumpRequest.line) {
      isProgrammaticScrollRef.current = true;
      editor.revealLineInCenter(jumpRequest.line, monaco?.editor?.ScrollType?.Smooth ?? 0);
      if (programmaticScrollTimerRef.current) clearTimeout(programmaticScrollTimerRef.current);
      programmaticScrollTimerRef.current = setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 250);
    }
  }, [jumpRequest, activeFile?._id, openFile]);

  // Follow mode: keep editor synced to followed collaborator's active file & viewport
  useEffect(() => {
    if (!followingUser) return;

    const isStillOnline = onlineUsers.some((u) => u.userId === followingUser.userId);
    const followedState = collaboratorsByUserId[followingUser.userId];
    if (!isStillOnline || !followedState) {
      stopFollowing();
      return;
    }

    if (followedState.activeFileId && activeFile?._id !== followedState.activeFileId) {
      const targetExists = files.some(
        (f) => f._id === followedState.activeFileId && f.type === 'file'
      );
      if (targetExists) {
        openFile(followedState.activeFileId);
        return;
      }
    }

    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const targetLine = followedState.viewport?.topLine ?? followedState.cursor?.line;
    if (!editor || !targetLine) return;

    const visibleRanges = editor.getVisibleRanges();
    const visibleStart = visibleRanges?.[0]?.startLineNumber ?? 1;
    const visibleEnd = visibleRanges?.[0]?.endLineNumber ?? 1;

    const outsideVisibleRange = targetLine < visibleStart || targetLine > visibleEnd;
    const shiftedSignificantly = Math.abs(targetLine - visibleStart) > 3;

    if (outsideVisibleRange || shiftedSignificantly) {
      isProgrammaticScrollRef.current = true;
      editor.revealLineNearTop(targetLine, monaco?.editor?.ScrollType?.Immediate ?? 1);
      if (programmaticScrollTimerRef.current) clearTimeout(programmaticScrollTimerRef.current);
      programmaticScrollTimerRef.current = setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 350);
    }
  }, [
    followingUser,
    collaboratorsByUserId,
    onlineUsers,
    activeFile?._id,
    files,
    openFile,
    stopFollowing,
  ]);

  // Stop following automatically on user wheel/scroll, click inside editor, or Escape key
  useEffect(() => {
    if (!followingUser) return undefined;

    const editor = editorRef.current;
    const domNode = editor?.getDomNode();

    const handleUserScroll = () => {
      stopFollowing();
    };

    domNode?.addEventListener('wheel', handleUserScroll, { passive: true });
    const mouseDisposable = editor?.onMouseDown(() => {
      stopFollowing();
    });

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        stopFollowing();
      }
    };
    window.addEventListener('keydown', handleEscape);

    return () => {
      domNode?.removeEventListener('wheel', handleUserScroll);
      mouseDisposable?.dispose();
      window.removeEventListener('keydown', handleEscape);
    };
  }, [followingUser, editorReady, stopFollowing]);

  // Intercept Ctrl/Cmd+S and Ctrl/Cmd+Enter inside the editor workspace
  useEffect(() => {
    const handleKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        toast('Changes are saved automatically', { id: 'autosave-toast', icon: '💾' });
      } else if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        if (!isViewer && isConnected && !isRunning) {
          event.preventDefault();
          onRunRef.current?.();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (programmaticScrollTimerRef.current) {
        clearTimeout(programmaticScrollTimerRef.current);
      }
    };
  }, [isViewer, isConnected, isRunning]);

  const handleEditorMount = useCallback((editor, monaco) => {
    globalThis.monaco = monaco;
    registerCustomMonacoThemes(monaco);
    editorRef.current = editor;
    monacoRef.current = monaco;
    setEditorReady(true);

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      toast('Changes are saved automatically', { id: 'autosave-toast', icon: '💾' });
    });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onRunRef.current?.();
    });

    const quickActions = [
      { id: 'ai-explain', action: 'explain', label: 'AI: Explain selection', question: 'Explain the selected code.' },
      { id: 'ai-fix', action: 'fix', label: 'AI: Fix this error', question: 'Help fix the error in this code using the last run output.' },
      { id: 'ai-tests', action: 'tests', label: 'AI: Generate tests', question: 'Generate unit tests for this code.' },
      { id: 'ai-refactor', action: 'refactor', label: 'AI: Refactor', question: 'Suggest a cleaner refactor for this code.' },
      { id: 'ai-comment', action: 'comment', label: 'AI: Add comments', question: 'Add concise documentation comments to this code.' },
      { id: 'ai-optimize', action: 'optimize', label: 'AI: Optimize', question: 'Optimize this code for performance and clarity.' },
    ];

    quickActions.forEach((qa, idx) => {
      editor.addAction({
        id: `devdynamics.${qa.id}`,
        label: qa.label,
        contextMenuGroupId: '9_devdynamics_ai',
        contextMenuOrder: idx + 1,
        run: (ed) => {
          const sel = ed.getSelection();
          const selection =
            sel && !sel.isEmpty()
              ? { startLine: sel.startLineNumber, endLine: sel.endLineNumber }
              : null;
          useAIStore.getState().triggerQuickActionFromEditor({
            action: qa.action,
            question: qa.question,
            selection,
            currentFileId: useFileStore.getState().activeFileId,
            includeLastRun: qa.action === 'fix',
          });
        },
      });
    });

    editor.onMouseDown((e) => {
      if (
        e.target?.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN &&
        e.target?.position?.lineNumber
      ) {
        const fileId = useFileStore.getState().activeFileId;
        if (fileId) {
          onToggleBreakpointRef.current?.(fileId, e.target.position.lineNumber);
        }
      }
    });
  }, []);

  useEffect(() => {
    if (editorReady && monacoRef.current?.editor?.setTheme) {
      monacoRef.current.editor.setTheme(effectiveTheme);
    }
  }, [editorReady, effectiveTheme]);

  const handleFormatDocument = useCallback(() => {
    editorRef.current?.getAction('editor.action.formatDocument')?.run();
  }, []);

  const isWaitingForSync = isLoadingFiles || !hasInitialSync || (Boolean(activeFile) && !isBound);

  return (
    <div className="flex h-full min-h-0 flex-col bg-app-bg">
      <EditorToolbar
        file={activeFile}
        status={status}
        synced={synced}
        isSaving={isSaving}
        isViewer={isViewer}
        isRunning={isRunning}
        isDebugRecording={isDebugRecording}
        isConnected={isConnected}
        onRun={onRun}
        onDebug={onDebug}
        onFormatDocument={handleFormatDocument}
      />

      <EditorTabs />
      {isViewer && <ViewOnlyBanner />}
      <FollowingBanner />
      <TypingIndicator />

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {isWaitingForSync && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-app-bg/95 text-accent">
            <Spinner size="lg" label="Syncing collaborative workspace" />
            <p className="text-sm text-content-muted">
              {isLoadingFiles ? 'Loading workspace files...' : 'Syncing document with room...'}
            </p>
          </div>
        )}

        {!isWaitingForSync && !activeFile && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center bg-app-bg">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-border-default bg-surface text-content-subtle">
              <FileCode2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-base font-medium text-content">No file open</h2>
            <p className="mt-1 max-w-sm text-xs text-content-muted">
              Select a file from the explorer on the left or create a new file to start editing.
            </p>
          </div>
        )}

        <div className={activeFile ? 'h-full w-full' : 'hidden'}>
          <Editor
            height="100%"
            theme={effectiveTheme}
            onMount={handleEditorMount}
            loading={null}
            options={{
              readOnly: isViewer,
              glyphMargin: true,
              automaticLayout: true,
              fontSize,
              fontFamily,
              fontLigatures,
              lineHeight,
              tabSize,
              insertSpaces,
              wordWrap,
              minimap: { enabled: minimap },
              bracketPairColorization: { enabled: bracketPairColorization },
              smoothScrolling: true,
              cursorSmoothCaretAnimation: smoothCursor ? 'on' : 'off',
              renderWhitespace,
              formatOnPaste,
              lineNumbers,
              scrollBeyondLastLine: false,
              quickSuggestions: true,
              padding: { top: 12, bottom: 12 },
            }}
          />
        </div>
      </div>
    </div>
  );
}
