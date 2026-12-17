import { Eye, FileCode2, MoreVertical, Pencil, UserX } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { useAuth } from '../../hooks/useAuth.js';
import { usePresence } from '../../hooks/usePresence.js';
import { useAwarenessStore } from '../../store/awarenessStore.js';
import { useRoomStore } from '../../store/roomStore.js';
import { Avatar } from '../ui/Avatar.jsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.jsx';
import { Dropdown, DropdownItem } from '../ui/Dropdown.jsx';
import { RoleBadge } from './RoleBadge.jsx';

export function ParticipantsList({ room }) {
  const { user } = useAuth();
  const currentUserId = user?._id || user?.id;
  const isOwner = room?.myRole === 'owner';

  const { sortedMembers, onlineCount } = usePresence();
  const changeMemberRole = useRoomStore((state) => state.changeMemberRole);
  const kickMember = useRoomStore((state) => state.kickMember);
  const roomFiles = useRoomStore((state) => state.roomFiles);

  const collaboratorsByUserId = useAwarenessStore((state) => state.collaboratorsByUserId);
  const followingUser = useAwarenessStore((state) => state.followingUser);
  const startFollowing = useAwarenessStore((state) => state.startFollowing);
  const stopFollowing = useAwarenessStore((state) => state.stopFollowing);

  const [memberToKick, setMemberToKick] = useState(null);
  const [isKicking, setIsKicking] = useState(false);

  const fileNameById = new Map(roomFiles.map((f) => [f._id, f.name]));

  const handleRoleChange = async (member, newRole) => {
    if (member.role === newRole) return;
    try {
      await changeMemberRole(room.roomId, member.userId, newRole);
      toast.success(`${member.name} is now ${newRole}`);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update role');
    }
  };

  const handleConfirmKick = async () => {
    if (!memberToKick) return;
    setIsKicking(true);
    try {
      await kickMember(room.roomId, memberToKick.userId);
      toast.success(`${memberToKick.name} was removed from the room`);
      setMemberToKick(null);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to remove member');
    } finally {
      setIsKicking(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border-default px-4 py-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-content-muted">
          Participants ({sortedMembers.length})
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs text-success">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
          <span>{onlineCount} online</span>
        </span>
      </div>

      <ul className="flex-1 divide-y divide-border-default/60 overflow-y-auto px-2 py-1">
        {sortedMembers.map((member) => {
          const isCurrentUser = member.userId === currentUserId;
          const canManage = isOwner && member.role !== 'owner' && !isCurrentUser;
          const collab = member.isOnline ? collaboratorsByUserId[member.userId] : null;
          const isTyping = Boolean(collab?.isTyping);
          const activeFileName = collab?.activeFileId
            ? fileNameById.get(collab.activeFileId)
            : null;
          const isFollowing = followingUser?.userId === member.userId;
          const canFollow = member.isOnline && !isCurrentUser && Boolean(collab);

          return (
            <li
              key={member.userId}
              className="flex items-center justify-between gap-2 rounded-xl px-2 py-2.5 hover:bg-hover/60 transition-colors"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative">
                  <Avatar
                    name={member.name}
                    avatar={member.avatar}
                    color={member.color}
                    size="sm"
                    isOnline={member.isOnline}
                  />
                  {isTyping && (
                    <span
                      title={`${member.name} is typing`}
                      className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-surface bg-accent text-accent-contrast"
                    >
                      <Pencil className="h-2.5 w-2.5 animate-pulse" aria-hidden="true" />
                    </span>
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: member.color || '#6366f1' }}
                      title={`Cursor color ${member.color}`}
                      aria-hidden="true"
                    />
                    <span className="truncate text-sm font-medium text-content">
                      {member.name}
                    </span>
                    {isCurrentUser && <span className="text-xs text-content-muted">(you)</span>}
                  </div>

                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <RoleBadge role={member.role} />
                    {member.isOnline ? (
                      activeFileName ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-content-muted">
                          <FileCode2 className="h-3 w-3 text-accent" aria-hidden="true" />
                          <span className="truncate max-w-[90px]">{activeFileName}</span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-content-subtle">Online</span>
                      )
                    ) : (
                      <span className="text-[11px] text-content-subtle">Offline</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {canFollow && (
                  <button
                    type="button"
                    aria-pressed={isFollowing}
                    aria-label={
                      isFollowing ? `Stop following ${member.name}` : `Follow ${member.name}`
                    }
                    onClick={() =>
                      isFollowing
                        ? stopFollowing()
                        : startFollowing({
                            userId: member.userId,
                            name: member.name,
                            color: member.color,
                          })
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                      isFollowing
                        ? 'border-accent/50 bg-accent text-accent-contrast'
                        : 'border-border-strong bg-surface text-content-muted hover:bg-hover hover:text-content'
                    }`}
                  >
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    <span>{isFollowing ? 'Following' : 'Follow'}</span>
                  </button>
                )}

                {canManage && (
                  <Dropdown
                    trigger={
                      <button
                        type="button"
                        aria-label={`Manage ${member.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-content-muted hover:bg-hover hover:text-content transition-colors"
                      >
                        <MoreVertical className="h-4 w-4" aria-hidden="true" />
                      </button>
                    }
                  >
                    <DropdownItem
                      disabled={member.role === 'editor'}
                      onClick={() => handleRoleChange(member, 'editor')}
                    >
                      <Pencil className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      <span>Make Editor</span>
                    </DropdownItem>
                    <DropdownItem
                      disabled={member.role === 'viewer'}
                      onClick={() => handleRoleChange(member, 'viewer')}
                    >
                      <Eye className="h-3.5 w-3.5 text-content-muted" aria-hidden="true" />
                      <span>Make Viewer</span>
                    </DropdownItem>
                    <div className="my-1 border-t border-border-default" />
                    <DropdownItem danger onClick={() => setMemberToKick(member)}>
                      <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Kick from room</span>
                    </DropdownItem>
                  </Dropdown>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        isOpen={Boolean(memberToKick)}
        onClose={() => setMemberToKick(null)}
        onConfirm={handleConfirmKick}
        title="Remove participant"
        description={
          memberToKick
            ? `Are you sure you want to remove ${memberToKick.name} from "${room.name}"? They will lose access immediately.`
            : ''
        }
        confirmLabel="Kick Member"
        isLoading={isKicking}
      />
    </div>
  );
}
