import { Pencil } from 'lucide-react';
import { useAwarenessStore } from '../../store/awarenessStore.js';

export function TypingIndicator() {
  const remoteCollaborators = useAwarenessStore((state) => state.remoteCollaborators);
  const typingUsers = remoteCollaborators.filter((u) => u.isTyping);

  if (typingUsers.length === 0) {
    return null;
  }

  let text;
  if (typingUsers.length === 1) {
    text = `${typingUsers[0].name} is typing...`;
  } else if (typingUsers.length === 2) {
    text = `${typingUsers[0].name} and ${typingUsers[1].name} are typing...`;
  } else {
    text = `${typingUsers.length} people are typing...`;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 border-b border-border-default bg-surface/60 px-3 py-1 text-xs text-content-muted"
    >
      <Pencil className="h-3 w-3 animate-pulse text-accent" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

