import { MessageSquare } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.js';
import { useChat } from '../../hooks/useChat.js';
import { ChatComposer } from './ChatComposer.jsx';
import { MessageList } from './MessageList.jsx';
import { TypingIndicator } from './TypingIndicator.jsx';

export function ChatPanel({ room }) {
  const { user } = useAuth();
  const currentUserId = user?._id || user?.id;
  const isOwner = room?.myRole === 'owner';
  const isViewer = room?.myRole === 'viewer';

  const {
    messages,
    hasMore,
    isLoading,
    isLoadingMore,
    typingUsers,
    isConnected,
    sendMessage,
    retryMessage,
    emitTyping,
    toggleReaction,
    editMessage,
    deleteMessage,
    loadOlder,
  } = useChat(room.roomId);

  return (
    <div className="flex h-full flex-col bg-surface/40">
      <div className="flex items-center justify-between border-b border-border-default/80 px-4 py-3">
        <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-content-muted">
          <MessageSquare className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
          <span>Room Chat</span>
        </span>
        <span className="text-[11px] text-content-subtle">
          {room.memberCount} {room.memberCount === 1 ? 'member' : 'members'}
        </span>
      </div>

      <MessageList
        messages={messages}
        hasMore={hasMore}
        isLoading={isLoading}
        isLoadingMore={isLoadingMore}
        currentUserId={currentUserId}
        isOwner={isOwner}
        isViewer={isViewer}
        members={room.members || []}
        onLoadOlder={loadOlder}
        onToggleReaction={toggleReaction}
        onEdit={editMessage}
        onDelete={deleteMessage}
        onRetry={retryMessage}
      />

      <TypingIndicator typingUsers={typingUsers} />

      <ChatComposer
        roomId={room.roomId}
        isConnected={isConnected}
        onSend={sendMessage}
        onTyping={emitTyping}
      />
    </div>
  );
}

