import { Bot, Sparkles } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useAIStore } from '../../store/aiStore.js';
import { AIMessage } from './AIMessage.jsx';

const EXAMPLE_PROMPTS = [
  'Explain what the active file does step by step.',
  'Where could edge cases or null errors happen here?',
  'Generate unit tests for the main functions in this project.',
  'Suggest a cleaner refactor with edit proposals.',
];

export function AIMessageList({
  roomId,
  isViewer,
  onPromptClick,
  onRegenerate,
  onReAskEdit,
}) {
  const messages = useAIStore((state) => state.messages);
  const isLoadingMessages = useAIStore((state) => state.isLoadingMessages);
  const streamingMessageId = useAIStore((state) => state.streamingMessageId);
  const streamPhase = useAIStore((state) => state.streamPhase);
  const streamNote = useAIStore((state) => state.streamNote);

  const containerRef = useRef(null);
  const isNearBottomRef = useRef(true);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  useEffect(() => {
    const el = containerRef.current;
    if (el && isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  if (isLoadingMessages) {
    return (
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {[1, 2].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl bg-surface-2/50" />
        ))}
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto p-4 text-center">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl border border-indigo-500/30 bg-indigo-500/10 text-indigo-400">
          <Bot className="h-5 w-5" />
        </div>
        <h3 className="text-sm font-medium text-content">DevDynamics AI</h3>
        <p className="mt-1 max-w-xs text-xs text-content-muted">
          Private pair-programmer grounded in your room&apos;s codebase. Try an example:
        </p>
        <div className="mt-4 w-full space-y-1.5">
          {EXAMPLE_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onPromptClick(prompt)}
              className="flex w-full items-center gap-2 rounded-lg border border-border-default bg-surface/60 px-3 py-2 text-left text-xs text-content-muted transition-colors hover:border-indigo-500/40 hover:bg-hover hover:text-content"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
              <span>{prompt}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  let lastAssistantId = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') {
      lastAssistantId = messages[i]._id;
      break;
    }
  }

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="flex-1 space-y-3 overflow-y-auto p-3"
    >
      {messages.map((msg) => (
        <AIMessage
          key={msg._id}
          roomId={roomId}
          message={msg}
          isViewer={isViewer}
          isLastAssistant={msg._id === lastAssistantId}
          streamPhase={msg._id === streamingMessageId ? streamPhase : null}
          streamNote={msg._id === streamingMessageId ? streamNote : null}
          onRegenerate={onRegenerate}
          onReAskEdit={onReAskEdit}
        />
      ))}
    </div>
  );
}
