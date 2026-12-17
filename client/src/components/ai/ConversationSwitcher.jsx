import { MessageSquarePlus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAIStore } from '../../store/aiStore.js';

export function ConversationSwitcher({ roomId }) {
  const conversations = useAIStore((state) => state.conversations);
  const activeConversationId = useAIStore((state) => state.activeConversationId);
  const selectConversation = useAIStore((state) => state.selectConversation);
  const startNewConversation = useAIStore((state) => state.startNewConversation);
  const deleteConversation = useAIStore((state) => state.deleteConversation);

  const handleDelete = async (e) => {
    e.stopPropagation();
    if (!activeConversationId) return;
    try {
      await deleteConversation(roomId, activeConversationId);
      toast.success('Conversation deleted');
    } catch {
      toast.error('Failed to delete conversation');
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      <select
        value={activeConversationId || ''}
        onChange={(e) => {
          const val = e.target.value;
          if (!val) startNewConversation();
          else selectConversation(roomId, val);
        }}
        aria-label="Select AI conversation"
        className="min-w-0 flex-1 truncate rounded-lg border border-border-default bg-app-bg px-2 py-1 text-xs text-content outline-none focus:border-indigo-500"
      >
        <option value="">New conversation</option>
        {conversations.map((c) => (
          <option key={c._id} value={c._id}>
            {c.title}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={startNewConversation}
        title="New conversation"
        aria-label="New conversation"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface text-content-muted hover:bg-hover hover:text-content"
      >
        <MessageSquarePlus className="h-3.5 w-3.5" />
      </button>

      {activeConversationId && (
        <button
          type="button"
          onClick={handleDelete}
          title="Delete conversation"
          aria-label="Delete conversation"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface text-content-muted hover:bg-rose-500/15 hover:text-rose-300"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
