import { Bug } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useAIStore } from '../../store/aiStore.js';
import { useFileStore } from '../../store/fileStore.js';
import { useRoomStore } from '../../store/roomStore.js';
import { AIComposer } from './AIComposer.jsx';
import { AIMessageList } from './AIMessageList.jsx';
import { ConversationSwitcher } from './ConversationSwitcher.jsx';
import { IndexStatus } from './IndexStatus.jsx';
import { SearchDebug } from './SearchDebug.jsx';

export function AIPanel({ room }) {
  const roomId = room.roomId;
  const isViewer = room.myRole === 'viewer';
  const socketStatus = useRoomStore((state) => state.socketStatus);
  const isConnected = socketStatus === 'connected';

  const [showDebug, setShowDebug] = useState(false);

  const streamingMessageId = useAIStore((state) => state.streamingMessageId);
  const pendingQuickAction = useAIStore((state) => state.pendingQuickAction);
  const clearPendingQuickAction = useAIStore((state) => state.clearPendingQuickAction);
  const askQuestion = useAIStore((state) => state.askQuestion);
  const stopGeneration = useAIStore((state) => state.stopGeneration);
  const messages = useAIStore((state) => state.messages);

  const handleSend = useCallback(
    async (payload) => {
      try {
        await askQuestion({ roomId, ...payload });
      } catch (error) {
        toast.error(error?.message || 'Failed to send AI request');
      }
    },
    [roomId, askQuestion]
  );

  // Execute quick actions triggered from Monaco's right-click context menu
  useEffect(() => {
    if (!pendingQuickAction || !isConnected || streamingMessageId) return;
    const payload = pendingQuickAction;
    clearPendingQuickAction();
    setShowDebug(false);
    handleSend(payload);
  }, [pendingQuickAction, isConnected, streamingMessageId, clearPendingQuickAction, handleSend]);

  const handleRegenerate = () => {
    if (streamingMessageId || !isConnected) return;
    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUserMsg) return;
    handleSend({
      question: lastUserMsg.content,
      action: lastUserMsg.action || 'ask',
      currentFileId: useFileStore.getState().activeFileId,
      includeLastRun: true,
    });
  };

  const handleReAskEdit = (edit) => {
    if (streamingMessageId || !isConnected) return;
    handleSend({
      question: `The file ${edit.filePath} changed around lines ${edit.startLine}-${edit.endLine}. Please re-check the current code and propose an updated edit for: ${edit.description || 'the requested change'}`,
      action: 'fix',
      currentFileId: edit.fileId || useFileStore.getState().activeFileId,
      includeLastRun: true,
    });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-surface/30">
      <div className="space-y-2 border-b border-border-default/80 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <ConversationSwitcher roomId={roomId} />
          </div>
          <button
            type="button"
            onClick={() => setShowDebug((v) => !v)}
            title="Toggle RAG retrieval debug view"
            aria-pressed={showDebug}
            className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
              showDebug
                ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
                : 'border-border-default bg-surface text-content-muted hover:bg-hover hover:text-content'
            }`}
          >
            <Bug className="h-3 w-3" />
            <span>Debug</span>
          </button>
        </div>

        {!showDebug && <IndexStatus roomId={roomId} isViewer={isViewer} />}
      </div>

      {showDebug ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <SearchDebug room={room} />
        </div>
      ) : (
        <>
          <AIMessageList
            roomId={roomId}
            isViewer={isViewer}
            onPromptClick={(q) =>
              handleSend({
                question: q,
                action: 'ask',
                currentFileId: useFileStore.getState().activeFileId,
                includeLastRun: true,
              })
            }
            onRegenerate={handleRegenerate}
            onReAskEdit={handleReAskEdit}
          />

          <AIComposer
            roomId={roomId}
            isConnected={isConnected}
            isGenerating={Boolean(streamingMessageId)}
            onSend={handleSend}
            onStop={() => stopGeneration(roomId)}
          />
        </>
      )}
    </div>
  );
}
