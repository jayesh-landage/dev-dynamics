import { ArrowDown, MessageSquare } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Spinner } from '../ui/Spinner.jsx';
import { MessageBubble } from './MessageBubble.jsx';

const TWO_MINUTES_MS = 2 * 60 * 1000;

function getDateLabel(iso) {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(date, today)) return 'Today';
  if (sameDay(date, yesterday)) return 'Yesterday';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function MessageList({
  messages,
  hasMore,
  isLoading,
  isLoadingMore,
  currentUserId,
  isOwner,
  isViewer,
  members,
  onLoadOlder,
  onToggleReaction,
  onEdit,
  onDelete,
  onRetry,
}) {
  const containerRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const prevLengthRef = useRef(0);
  const prevFirstIdRef = useRef(null);
  const scrollSnapshotRef = useRef(null);
  const [hasNewBelow, setHasNewBelow] = useState(false);

  const scrollToBottom = (behavior = 'auto') => {
    const el = containerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    setHasNewBelow(false);
  };

  // Preserve scroll offset when older messages are prepended
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || !scrollSnapshotRef.current) return;

    const { scrollHeight: prevHeight, scrollTop: prevTop } = scrollSnapshotRef.current;
    el.scrollTop = el.scrollHeight - prevHeight + prevTop;
    scrollSnapshotRef.current = null;
  }, [messages]);

  // Auto-scroll to bottom on initial load or new bottom messages when near bottom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const prevLen = prevLengthRef.current;
    const prevFirst = prevFirstIdRef.current;
    const currFirst = messages[0]?._id || messages[0]?.tempId || null;

    const isInitialFill = prevLen === 0 && messages.length > 0;
    const isPrepend = prevFirst && currFirst && prevFirst !== currFirst && messages.length > prevLen;

    if (isInitialFill) {
      scrollToBottom('auto');
    } else if (!isPrepend && messages.length > prevLen) {
      const lastMsg = messages[messages.length - 1];
      const isOwnNew = lastMsg?.sender?._id === currentUserId;
      if (isNearBottomRef.current || isOwnNew) {
        scrollToBottom('smooth');
      } else {
        setHasNewBelow(true);
      }
    }

    prevLengthRef.current = messages.length;
    prevFirstIdRef.current = currFirst;
  }, [messages, currentUserId]);

  const handleScroll = async () => {
    const el = containerRef.current;
    if (!el) return;

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 100;
    if (isNearBottomRef.current && hasNewBelow) {
      setHasNewBelow(false);
    }

    if (el.scrollTop < 40 && hasMore && !isLoadingMore && !isLoading) {
      scrollSnapshotRef.current = {
        scrollHeight: el.scrollHeight,
        scrollTop: el.scrollTop,
      };
      try {
        await onLoadOlder();
      } catch {
        scrollSnapshotRef.current = null;
      }
    }
  };

  if (isLoading && messages.length === 0) {
    return (
      <div className="flex-1 space-y-3 overflow-hidden p-3" aria-label="Loading messages">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="animate-pulse space-y-1.5">
            <div className="h-3 w-24 rounded bg-surface-2" />
            <div className="h-10 w-3/4 rounded-xl bg-surface-2/70" />
          </div>
        ))}
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
        <MessageSquare className="mb-2 h-7 w-7 text-content-subtle" aria-hidden="true" />
        <p className="text-sm font-medium text-content-muted">No messages yet. Say hi!</p>
        <p className="mt-1 text-xs text-content-subtle">
          Discuss code, share snippets, and collaborate in real time.
        </p>
      </div>
    );
  }

  let lastDateLabel = null;

  return (
    <div className="relative flex-1 overflow-hidden">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="h-full overflow-y-auto pb-3 pt-2"
      >
        {isLoadingMore && (
          <div className="flex justify-center py-2 text-indigo-400">
            <Spinner size="sm" label="Loading older messages" />
          </div>
        )}

        {messages.map((msg, idx) => {
          const dateLabel = getDateLabel(msg.createdAt);
          const showDateSeparator = dateLabel !== lastDateLabel;
          lastDateLabel = dateLabel;

          const prev = idx > 0 ? messages[idx - 1] : null;
          const isGrouped =
            !showDateSeparator &&
            prev &&
            prev.type !== 'system' &&
            msg.type !== 'system' &&
            prev.sender?._id &&
            prev.sender._id === msg.sender?._id &&
            new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() <
              TWO_MINUTES_MS;

          const isOwn = Boolean(msg.sender?._id && msg.sender._id === currentUserId);

          return (
            <div key={msg._id || msg.tempId}>
              {showDateSeparator && (
                <div className="my-3 flex items-center gap-2 px-3">
                  <div className="h-px flex-1 bg-surface-2" />
                  <span className="text-[10px] font-medium uppercase tracking-wider text-content-subtle">
                    {dateLabel}
                  </span>
                  <div className="h-px flex-1 bg-surface-2" />
                </div>
              )}

              <MessageBubble
                message={msg}
                isOwn={isOwn}
                isGrouped={isGrouped}
                isOwner={isOwner}
                isViewer={isViewer}
                currentUserId={currentUserId}
                members={members}
                onToggleReaction={onToggleReaction}
                onEdit={onEdit}
                onDelete={onDelete}
                onRetry={onRetry}
              />
            </div>
          );
        })}
      </div>

      {hasNewBelow && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          className="absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full border border-indigo-500/40 bg-indigo-600 px-3 py-1 text-xs font-medium text-white shadow-lg hover:bg-indigo-500"
        >
          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          <span>New messages</span>
        </button>
      )}
    </div>
  );
}

