export function TypingIndicator({ typingUsers = [] }) {
  if (typingUsers.length === 0) return null;

  let label;
  if (typingUsers.length === 1) {
    label = `${typingUsers[0].name} is typing...`;
  } else if (typingUsers.length === 2) {
    label = `${typingUsers[0].name} and ${typingUsers[1].name} are typing...`;
  } else {
    label = `${typingUsers.length} people are typing...`;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 px-3 py-1 text-[11px] text-content-muted"
    >
      <span className="inline-flex gap-0.5" aria-hidden="true">
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400 [animation-delay:-0.2s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400 [animation-delay:-0.1s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400" />
      </span>
      <span>{label}</span>
    </div>
  );
}

