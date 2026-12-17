import {
  Clock,
  Copy,
  CopyPlus,
  KeyRound,
  Lock,
  LogOut,
  MoreVertical,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';
import { useRoomStore } from '../../store/roomStore.js';
import { ROOM_LANGUAGES } from '../../utils/validators.js';
import { Badge } from '../ui/Badge.jsx';
import { Card } from '../ui/Card.jsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.jsx';
import { Dropdown, DropdownItem } from '../ui/Dropdown.jsx';
import { RoleBadge } from './RoleBadge.jsx';

function formatRelativeTime(dateInput) {
  if (!dateInput) return '';
  const diffMs = Date.now() - new Date(dateInput).getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(dateInput).toLocaleDateString();
}

function getLanguageLabel(value) {
  return ROOM_LANGUAGES.find((l) => l.value === value)?.label || value;
}

export function RoomCard({ room }) {
  const navigate = useNavigate();
  const toggleFavorite = useRoomStore((state) => state.toggleFavorite);
  const duplicateRoom = useRoomStore((state) => state.duplicateRoom);
  const leaveRoom = useRoomStore((state) => state.leaveRoom);
  const deleteRoom = useRoomStore((state) => state.deleteRoom);

  const [confirmAction, setConfirmAction] = useState(null);
  const [isMutating, setIsMutating] = useState(false);

  const handleFavorite = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await toggleFavorite(room.roomId);
    } catch {
      toast.error('Failed to update favorite');
    }
  };

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}/join/${room.roomId}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Invite link copied');
    } catch {
      toast.error('Failed to copy invite link');
    }
  };

  const handleDuplicate = async () => {
    try {
      const cloned = await duplicateRoom(room.roomId);
      toast.success(`Duplicated as "${cloned.name}"`);
      navigate(`/room/${cloned.roomId}`);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to duplicate room');
    }
  };

  const handleConfirm = async () => {
    setIsMutating(true);
    try {
      if (confirmAction === 'delete') {
        await deleteRoom(room.roomId);
        toast.success(`Deleted "${room.name}"`);
      } else if (confirmAction === 'leave') {
        await leaveRoom(room.roomId);
        toast.success(`Left "${room.name}"`);
      }
      setConfirmAction(null);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Action failed');
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <>
      <div className="group relative h-full min-w-0">
        <Link
          to={`/room/${room.roomId}`}
          className="block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Card className="flex h-full flex-col justify-between p-5 shadow-sm transition-all duration-150 group-hover:border-accent/50 group-hover:shadow-md">
            <div>
              {/* Top row: language badge left, reserve space for square action buttons right */}
              <div className="flex items-center justify-between gap-2 pr-20">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="violet">{getLanguageLabel(room.language)}</Badge>
                  {room.isPrivate && (
                    <span title="Private room" className="text-content-muted">
                      <Lock className="h-4 w-4" aria-label="Private room" />
                    </span>
                  )}
                  {room.hasPassword && (
                    <span title="Password protected" className="text-warning">
                      <KeyRound className="h-4 w-4" aria-label="Password protected" />
                    </span>
                  )}
                </div>
              </div>

              <h2
                title={room.name}
                className="mt-3 truncate text-base font-semibold text-content transition-colors group-hover:text-accent"
              >
                {room.name}
              </h2>

              <p className="mt-1.5 line-clamp-2 min-h-[2.5rem] text-sm text-content-muted">
                {room.description || 'No description provided.'}
              </p>
            </div>

            <div className="mt-5 flex items-center justify-between gap-2 border-t border-border-default pt-4 text-xs text-content-muted">
              <div className="flex min-w-0 items-center gap-2.5">
                {room.ownerName && (
                  <span
                    title={`Owner: ${room.ownerName}`}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[10px] font-semibold text-accent"
                  >
                    {room.ownerName.slice(0, 2).toUpperCase()}
                  </span>
                )}

                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5 shrink-0 text-content-subtle" aria-hidden="true" />
                  <span>{room.memberCount}</span>
                </span>

                {room.onlineCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-success">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                    <span>{room.onlineCount}</span>
                  </span>
                )}

                <span className="inline-flex shrink-0 items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-content-subtle" aria-hidden="true" />
                  <span>{formatRelativeTime(room.updatedAt)}</span>
                </span>
              </div>

              <RoleBadge role={room.myRole} />
            </div>
          </Card>
        </Link>

        {/* Top-right equal square icon buttons */}
        <div
          className="absolute right-3 top-3.5 flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={handleFavorite}
            aria-label={room.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            title={room.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
              room.isFavorite
                ? 'text-amber-500 hover:bg-amber-500/10'
                : 'text-content-muted hover:bg-hover hover:text-content'
            }`}
          >
            <Star
              className="h-4 w-4"
              fill={room.isFavorite ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
          </button>

          <Dropdown
            align="right"
            trigger={
              <button
                type="button"
                aria-label={`Actions for ${room.name}`}
                title="Room actions"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-content-muted transition-colors hover:bg-hover hover:text-content"
              >
                <MoreVertical className="h-4 w-4" aria-hidden="true" />
              </button>
            }
          >
            <DropdownItem onClick={handleCopyInvite}>
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span>Copy invite link</span>
            </DropdownItem>
            <DropdownItem onClick={handleDuplicate}>
              <CopyPlus className="h-4 w-4" aria-hidden="true" />
              <span>Duplicate room</span>
            </DropdownItem>
            {room.myRole !== 'owner' ? (
              <DropdownItem danger onClick={() => setConfirmAction('leave')}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Leave room</span>
              </DropdownItem>
            ) : (
              <DropdownItem danger onClick={() => setConfirmAction('delete')}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Delete room</span>
              </DropdownItem>
            )}
          </Dropdown>
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleConfirm}
        isLoading={isMutating}
        title={confirmAction === 'delete' ? `Delete "${room.name}"?` : `Leave "${room.name}"?`}
        description={
          confirmAction === 'delete'
            ? 'This permanently deletes the room, all files, snapshots, chat history, and runs.'
            : 'You will need an invite link to rejoin this room later.'
        }
        confirmLabel={confirmAction === 'delete' ? 'Delete room' : 'Leave room'}
        variant="danger"
      />
    </>
  );
}
