import { Send, Square } from 'lucide-react';
import { useState } from 'react';
import { useAIStore } from '../../store/aiStore.js';
import { useDebugStore } from '../../store/debugStore.js';
import { useFileStore } from '../../store/fileStore.js';
import { useRunStore } from '../../store/runStore.js';
import { getActiveSelectionRange } from '../../utils/editorBridge.js';
import { ContextChips } from './ContextChips.jsx';
import { QuickActions } from './QuickActions.jsx';

export function AIComposer({
  roomId,
  isConnected,
  isGenerating,
  onSend,
  onStop,
}) {
  const storedDraft = useAIStore((state) => state.draftByRoom[roomId]);
  const getDraftForRoom = useAIStore((state) => state.getDraftForRoom);
  const setDraftForRoom = useAIStore((state) => state.setDraftForRoom);
  const draft = storedDraft !== undefined ? storedDraft : getDraftForRoom(roomId);

  const files = useFileStore((state) => state.files);
  const activeFileId = useFileStore((state) => state.activeFileId);
  const activeFile = files.find((f) => f._id === activeFileId && f.type === 'file') || null;

  const currentRun = useRunStore((state) => state.currentRun);
  const hasLastRun = Boolean(currentRun);
  const hasErrorRun = Boolean(
    currentRun &&
      (currentRun.status === 'failed' ||
        currentRun.status === 'timeout' ||
        currentRun.status === 'error')
  );

  const debugSession = useDebugStore((state) => state.session);
  const debugStep = useDebugStore((state) => state.step);

  const [includeCurrentFile, setIncludeCurrentFile] = useState(true);
  const [includeSelection, setIncludeSelection] = useState(true);
  const [includeLastRun, setIncludeLastRun] = useState(true);
  const [includeDebugState, setIncludeDebugState] = useState(true);
  const [selection, setSelection] = useState(() => getActiveSelectionRange());

  const refreshSelection = () => {
    setSelection(getActiveSelectionRange());
  };

  const submitQuestion = async (questionText, action = 'ask', overrideSelection = undefined) => {
    const trimmed = questionText.trim();
    if (!trimmed || !isConnected || isGenerating) return;

    const latestSel = overrideSelection !== undefined ? overrideSelection : getActiveSelectionRange();
    await onSend({
      question: trimmed,
      action,
      currentFileId: includeCurrentFile && activeFile ? activeFile._id : null,
      selection: includeSelection && latestSel ? latestSel : null,
      includeLastRun: Boolean(includeLastRun && hasLastRun),
      includeDebugState:
        includeDebugState && debugSession
          ? { sessionId: debugSession.sessionId, step: debugStep }
          : null,
    });
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!draft.trim() || !isConnected || isGenerating) return;
    const text = draft;
    setDraftForRoom(roomId, '');
    await submitQuestion(text, 'ask');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="border-t border-border-default/80 bg-app-bg/80 p-2.5">
      <QuickActions
        hasSelection={Boolean(selection)}
        hasErrorRun={hasErrorRun}
        disabled={!isConnected || isGenerating}
        onSelect={(action, q) => submitQuestion(q, action)}
      />

      <ContextChips
        activeFile={activeFile}
        selection={selection}
        hasLastRun={hasLastRun}
        debugStep={debugSession ? debugStep : null}
        includeCurrentFile={includeCurrentFile}
        includeSelection={includeSelection}
        includeLastRun={includeLastRun}
        includeDebugState={includeDebugState}
        onToggleCurrentFile={() => setIncludeCurrentFile((v) => !v)}
        onToggleSelection={() => setIncludeSelection((v) => !v)}
        onToggleLastRun={() => setIncludeLastRun((v) => !v)}
        onToggleDebugState={() => setIncludeDebugState((v) => !v)}
      />

      <form onSubmit={handleSubmit} className="flex items-end gap-1.5">
        <textarea
          rows={2}
          value={draft}
          maxLength={4000}
          disabled={!isConnected || isGenerating}
          onFocus={refreshSelection}
          onChange={(e) => setDraftForRoom(roomId, e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            !isConnected
              ? 'Disconnected from server. Reconnecting...'
              : isGenerating
              ? 'AI is responding...'
              : 'Ask DevDynamics AI... (Enter to send, Shift+Enter for newline)'
          }
          aria-label="Ask AI assistant"
          className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-border-default bg-surface/90 px-3 py-2 text-xs text-content placeholder:text-content-subtle outline-none focus:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
        />

        {isGenerating ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop generation"
            title="Stop generation"
            className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            <span>Stop</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={!isConnected || !draft.trim()}
            aria-label="Send AI prompt"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        )}
      </form>
    </div>
  );
}
