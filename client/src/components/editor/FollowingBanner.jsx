import { Eye, X } from 'lucide-react';
import { useAwarenessStore } from '../../store/awarenessStore.js';

export function FollowingBanner() {
  const followingUser = useAwarenessStore((state) => state.followingUser);
  const stopFollowing = useAwarenessStore((state) => state.stopFollowing);

  if (!followingUser) {
    return null;
  }

  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 border-b border-accent/30 bg-accent/15 px-3 py-1.5 text-xs text-content"
    >
      <div className="flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 rounded-full ring-2 ring-accent/40"
          style={{ backgroundColor: followingUser.color || '#6366f1' }}
          aria-hidden="true"
        />
        <Eye className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
        <span>
          Following <strong className="font-semibold text-content">{followingUser.name}</strong>
        </span>
        <span className="hidden sm:inline text-content-muted">
          (scroll, click, or press Esc to stop)
        </span>
      </div>

      <button
        type="button"
        onClick={stopFollowing}
        className="inline-flex items-center gap-1 rounded-md border border-accent/30 bg-accent/20 px-2 py-0.5 text-xs font-medium text-content hover:bg-accent/35 transition-colors"
      >
        <X className="h-3 w-3" aria-hidden="true" />
        <span>Stop</span>
      </button>
    </div>
  );
}

