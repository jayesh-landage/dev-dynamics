import { Eye } from 'lucide-react';
import { useAwarenessStore } from '../../store/awarenessStore.js';
import { Avatar } from '../ui/Avatar.jsx';
import { Tooltip } from '../ui/Tooltip.jsx';

export function CollaboratorsBar({ activeFileId }) {
  const remoteCollaborators = useAwarenessStore((state) => state.remoteCollaborators);
  const followingUser = useAwarenessStore((state) => state.followingUser);
  const requestJumpToUser = useAwarenessStore((state) => state.requestJumpToUser);
  const startFollowing = useAwarenessStore((state) => state.startFollowing);
  const stopFollowing = useAwarenessStore((state) => state.stopFollowing);

  const fileCollaborators = remoteCollaborators.filter(
    (c) => !activeFileId || c.activeFileId === activeFileId
  );

  if (fileCollaborators.length === 0) {
    return null;
  }

  return (
    <div
      role="group"
      aria-label="Active collaborators in this file"
      className="flex items-center gap-1.5"
    >
      {fileCollaborators.map((collab) => {
        const isFollowing = followingUser?.userId === collab.userId;

        return (
          <div
            key={collab.userId}
            className="inline-flex items-center gap-1 rounded-full border border-border-default bg-surface p-0.5 pr-1.5"
          >
            <Tooltip content={`Jump to ${collab.name}'s cursor`} position="bottom">
              <button
                type="button"
                onClick={() => requestJumpToUser(collab)}
                aria-label={`Jump to ${collab.name}'s cursor`}
                className="inline-flex items-center gap-1.5 rounded-full pr-1 text-xs text-content hover:opacity-90 transition-opacity"
              >
                <Avatar
                  name={collab.name}
                  avatar={collab.avatar}
                  color={collab.color}
                  size="xs"
                  isOnline
                />
                <span className="hidden xl:inline max-w-[80px] truncate font-medium">
                  {collab.name.split(' ')[0]}
                </span>
              </button>
            </Tooltip>

            <Tooltip
              content={isFollowing ? `Stop following ${collab.name}` : `Follow ${collab.name}`}
              position="bottom"
            >
              <button
                type="button"
                aria-pressed={isFollowing}
                aria-label={isFollowing ? `Stop following ${collab.name}` : `Follow ${collab.name}`}
                onClick={() => (isFollowing ? stopFollowing() : startFollowing(collab))}
                className={`inline-flex h-5 items-center gap-1 rounded-full px-1.5 text-[10px] font-medium transition-colors ${
                  isFollowing
                    ? 'bg-accent text-accent-contrast'
                    : 'bg-surface-2 text-content-muted hover:bg-hover hover:text-content'
                }`}
              >
                <Eye className="h-2.5 w-2.5" aria-hidden="true" />
                <span className="hidden lg:inline">{isFollowing ? 'Following' : 'Follow'}</span>
              </button>
            </Tooltip>
          </div>
        );
      })}
    </div>
  );
}

