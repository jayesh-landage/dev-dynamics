import { Code2, Send, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { getShareableEditorCode } from '../../utils/editorBridge.js';

const MAX_LENGTH = 4000;
const TYPING_THROTTLE_MS = 2000;
const TYPING_STOP_MS = 2000;

function getDraftKey(roomId) {
  return `devdynamics-chat-draft:${roomId}`;
}

export function ChatComposer({ roomId, isConnected, onSend, onTyping }) {
  const [draft, setDraft] = useState(() => {
    try {
      return localStorage.getItem(getDraftKey(roomId)) || '';
    } catch {
      return '';
    }
  });

  const textareaRef = useRef(null);
  const lastTypingEmitRef = useRef(0);
  const stopTypingTimerRef = useRef(null);

  useEffect(() => {
    try {
      setDraft(localStorage.getItem(getDraftKey(roomId)) || '');
    } catch {
      setDraft('');
    }
  }, [roomId]);

  useEffect(() => {
    try {
      if (draft) {
        localStorage.setItem(getDraftKey(roomId), draft);
      } else {
        localStorage.removeItem(getDraftKey(roomId));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [roomId, draft]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    if (el.scrollHeight > 0) {
      const maxHeight = 6 * 20; // ~6 lines
      el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
    }
  }, [draft]);

  useEffect(() => {
    return () => {
      if (stopTypingTimerRef.current) clearTimeout(stopTypingTimerRef.current);
    };
  }, []);

  const stopTypingNow = () => {
    if (stopTypingTimerRef.current) {
      clearTimeout(stopTypingTimerRef.current);
      stopTypingTimerRef.current = null;
    }
    lastTypingEmitRef.current = 0;
    onTyping(false);
  };

  const handleInput = (value) => {
    setDraft(value);
    if (!isConnected) return;

    const now = Date.now();
    if (value.trim() && now - lastTypingEmitRef.current >= TYPING_THROTTLE_MS) {
      lastTypingEmitRef.current = now;
      onTyping(true);
    }

    if (stopTypingTimerRef.current) clearTimeout(stopTypingTimerRef.current);
    if (value.trim()) {
      stopTypingTimerRef.current = setTimeout(() => {
        onTyping(false);
      }, TYPING_STOP_MS);
    } else {
      onTyping(false);
    }
  };

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed || !isConnected) return;
    if (trimmed.length > MAX_LENGTH) {
      toast.error(`Message exceeds ${MAX_LENGTH} characters`);
      return;
    }

    stopTypingNow();
    onSend({ text: trimmed, type: 'text' });
    setDraft('');
  };

  const handleShareCode = () => {
    if (!isConnected) return;
    const shared = getShareableEditorCode();
    if (!shared) {
      toast.error('Open a file in the editor to share code');
      return;
    }
    if (shared.error) {
      toast.error(shared.error);
      return;
    }

    onSend({
      text: shared.text,
      type: 'code',
      language: shared.language,
    });
    toast.success(
      shared.isSelection ? `Shared selection from ${shared.fileName}` : `Shared ${shared.fileName}`
    );
  };

  return (
    <div className="border-t border-border-default/80 bg-app-bg/70 p-2.5">
      {!isConnected && (
        <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Disconnected — reconnecting to chat. Your draft is saved.</span>
        </div>
      )}

      <div className="rounded-xl border border-border-default bg-surface/90 p-2 focus-within:border-indigo-500/70">
        <textarea
          ref={textareaRef}
          rows={1}
          value={draft}
          maxLength={MAX_LENGTH}
          disabled={!isConnected}
          onChange={(e) => handleInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder={
            isConnected
              ? 'Message the room... (Shift+Enter for newline)'
              : 'Waiting for connection...'
          }
          aria-label="Chat message input"
          className="w-full resize-none bg-transparent text-xs leading-5 text-content placeholder:text-content-subtle outline-none disabled:cursor-not-allowed disabled:opacity-60"
        />

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={!isConnected}
            onClick={handleShareCode}
            title="Share selected code (or active file) in chat"
            className="inline-flex items-center gap-1 rounded-lg border border-border-strong/80 bg-surface-2/80 px-2 py-1 text-[11px] font-medium text-content-muted hover:bg-hover hover:text-content disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Code2 className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
            <span>Share code</span>
          </button>

          <div className="flex items-center gap-2">
            {draft.length >= 3500 && (
              <span
                className={`text-[10px] ${
                  draft.length >= MAX_LENGTH ? 'text-rose-400' : 'text-content-muted'
                }`}
              >
                {draft.length}/{MAX_LENGTH}
              </span>
            )}

            <button
              type="button"
              disabled={!isConnected || !draft.trim()}
              onClick={handleSubmit}
              aria-label="Send message"
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
            >
              <Send className="h-3 w-3" aria-hidden="true" />
              <span>Send</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

