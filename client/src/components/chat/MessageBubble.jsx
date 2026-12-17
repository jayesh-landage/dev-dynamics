import { Copy, Pencil, RotateCcw, SmilePlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Avatar } from '../ui/Avatar.jsx';
import { Button } from '../ui/Button.jsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.jsx';
import { MessageContent } from './MessageContent.jsx';
import { ALLOWED_EMOJIS, ReactionBar } from './ReactionBar.jsx';

function formatRelativeTime(iso) {
  if (!iso) return '';
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function MessageBubble({
  message,
  isOwn,
  isGrouped,
  isOwner,
  isViewer,
  currentUserId,
  members,
  onToggleReaction,
  onEdit,
  onDelete,
  onRetry,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(message.text || '');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  if (message.type === 'system') {
    return (
      <div className="my-2 flex justify-center px-3">
        <span className="rounded-full border border-border-default/80 bg-surface/70 px-3 py-0.5 text-center text-[11px] text-content-muted">
          {message.text}
        </span>
      </div>
    );
  }

  const isDeleted = Boolean(message.deletedAt);
  const isOptimistic = Boolean(message.status);
  const canEdit = isOwn && !isDeleted && !isOptimistic && message.type !== 'system';
  const canDelete = (isOwn || isOwner) && !isDeleted && !isOptimistic;
  const fullTimestamp = message.createdAt ? new Date(message.createdAt).toLocaleString() : '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      toast.success('Copied message');
    } catch {
      toast.error('Failed to copy');
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    const trimmed = editText.trim();
    if (!trimmed || trimmed === message.text) {
      setIsEditing(false);
      return;
    }
    setIsSavingEdit(true);
    try {
      await onEdit(message._id, trimmed);
      setIsEditing(false);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to edit message');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      await onDelete(message._id);
      setConfirmDeleteOpen(false);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to delete message');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      className={`group relative flex flex-col px-3 ${isGrouped ? 'mt-0.5' : 'mt-3'} ${
        isOwn ? 'items-end' : 'items-start'
      }`}
      onMouseLeave={() => setPickerOpen(false)}
    >
      {!isGrouped && (
        <div className={`mb-1 flex items-center gap-2 ${isOwn ? 'flex-row-reverse' : ''}`}>
          <Avatar
            name={message.sender?.name || 'Deleted user'}
            avatar={message.sender?.avatar}
            color={message.sender?.color}
            size="xs"
          />
          <span className="text-xs font-medium text-content">
            {isOwn ? 'You' : message.sender?.name || 'Deleted user'}
          </span>
          <time
            dateTime={message.createdAt}
            title={fullTimestamp}
            className="text-[10px] text-content-subtle"
          >
            {formatRelativeTime(message.createdAt)}
          </time>
        </div>
      )}

      <div className={`relative max-w-[92%] ${isOwn ? 'items-end' : 'items-start'}`}>
        {!isDeleted && !isOptimistic && !isEditing && (
          <div
            className={`absolute -top-3 z-20 hidden items-center gap-0.5 rounded-lg border border-border-strong/80 bg-surface px-1 py-0.5 shadow-lg group-hover:flex ${
              isOwn ? 'left-0' : 'right-0'
            }`}
          >
            <button
              type="button"
              aria-label="Add reaction"
              onClick={() => setPickerOpen((prev) => !prev)}
              className="rounded p-1 text-content-muted hover:bg-hover hover:text-content"
            >
              <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Copy message"
              onClick={handleCopy}
              className="rounded p-1 text-content-muted hover:bg-hover hover:text-content"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {canEdit && (
              <button
                type="button"
                aria-label="Edit message"
                onClick={() => {
                  setEditText(message.text);
                  setIsEditing(true);
                }}
                className="rounded p-1 text-content-muted hover:bg-hover hover:text-content"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                aria-label="Delete message"
                onClick={() => setConfirmDeleteOpen(true)}
                className="rounded p-1 text-content-muted hover:bg-rose-500/15 hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {pickerOpen && (
          <div
            className={`absolute -top-10 z-30 flex items-center gap-1 rounded-full border border-border-strong bg-surface px-2 py-1 shadow-xl ${
              isOwn ? 'left-0' : 'right-0'
            }`}
          >
            {ALLOWED_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onToggleReaction(message._id, emoji);
                  setPickerOpen(false);
                }}
                className="rounded-full p-0.5 text-sm hover:scale-125 transition-transform"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <div
          className={`rounded-2xl px-3 py-2 ${
            isDeleted
              ? 'border border-border-default/80 bg-surface/50 text-content-subtle'
              : isOwn
                ? 'border border-indigo-500/30 bg-indigo-600/20 text-content'
                : 'border border-border-default bg-surface/90 text-content'
          } ${message.status === 'sending' ? 'opacity-70' : ''}`}
        >
          {isEditing ? (
            <form onSubmit={handleSaveEdit} className="space-y-2">
              <textarea
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                rows={2}
                maxLength={4000}
                autoFocus
                className="w-full min-w-[200px] rounded-lg border border-border-strong bg-app-bg p-2 text-xs text-content outline-none focus:border-indigo-500"
              />
              <div className="flex justify-end gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setIsEditing(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" isLoading={isSavingEdit}>
                  Save
                </Button>
              </div>
            </form>
          ) : (
            <MessageContent message={message} isViewer={isViewer} />
          )}

          {message.editedAt && !isDeleted && (
            <span className="mt-0.5 block text-[10px] text-content-muted">(edited)</span>
          )}
        </div>

        {message.status === 'sending' && (
          <span className="mt-0.5 block text-[10px] text-content-subtle">Sending...</span>
        )}

        {message.status === 'failed' && (
          <button
            type="button"
            onClick={() => onRetry(message)}
            className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-rose-400 hover:text-rose-300"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Failed - Retry</span>
          </button>
        )}

        {!isDeleted && !isOptimistic && (
          <ReactionBar
            reactions={message.reactions}
            currentUserId={currentUserId}
            members={members}
            onToggle={(emoji) => onToggleReaction(message._id, emoji)}
          />
        )}
      </div>

      <ConfirmDialog
        isOpen={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Delete message"
        description="Are you sure you want to delete this message? This action cannot be undone."
        confirmLabel="Delete"
        isLoading={isDeleting}
      />
    </div>
  );
}

