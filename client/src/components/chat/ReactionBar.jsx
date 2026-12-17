import { Tooltip } from '../ui/Tooltip.jsx';

export const ALLOWED_EMOJIS = ['👍', '❤️', '😂', '🎉', '🚀', '👀'];

export function ReactionBar({ reactions = [], currentUserId, members = [], onToggle }) {
  if (!reactions || reactions.length === 0) return null;

  const memberNameById = new Map(members.map((m) => [m.userId, m.name]));

  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {reactions.map((reaction) => {
        const count = reaction.userIds?.length || 0;
        if (count === 0) return null;

        const hasReacted = reaction.userIds.includes(currentUserId);
        const names = reaction.userIds
          .map((id) => (id === currentUserId ? 'You' : memberNameById.get(id) || 'Collaborator'))
          .join(', ');

        return (
          <Tooltip key={reaction.emoji} content={names} position="top">
            <button
              type="button"
              onClick={() => onToggle(reaction.emoji)}
              aria-pressed={hasReacted}
              aria-label={`${reaction.emoji} ${count} reactions (${names})`}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors ${
                hasReacted
                  ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-200'
                  : 'border-border-strong/80 bg-surface-2/70 text-content-muted hover:border-border-strong hover:bg-hover'
              }`}
            >
              <span>{reaction.emoji}</span>
              <span className="text-[11px] font-medium">{count}</span>
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

