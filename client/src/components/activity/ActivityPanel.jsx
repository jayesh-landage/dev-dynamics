import {
  Activity as ActivityIcon,
  Bot,
  Bug,
  FileEdit,
  FilePlus2,
  History,
  Play,
  Settings,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEffect } from 'react';
import { getSocket } from '../../services/socket.js';
import { useActivityStore } from '../../store/activityStore.js';
import { useFileStore } from '../../store/fileStore.js';
import { useRoomStore } from '../../store/roomStore.js';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'files', label: 'Files' },
  { id: 'runs', label: 'Runs' },
  { id: 'members', label: 'Members' },
  { id: 'snapshots', label: 'Snapshots' },
];

const TYPE_ICONS = {
  'member.joined': UserPlus,
  'member.left': UserMinus,
  'member.kicked': UserMinus,
  'member.role_changed': Users,
  'room.updated': Settings,
  'file.created': FilePlus2,
  'file.renamed': FileEdit,
  'file.moved': FileEdit,
  'file.deleted': Trash2,
  'run.started': Play,
  'debug.started': Bug,
  'debug.ended': Bug,
  'snapshot.created': History,
  'snapshot.restored': History,
  'ai.edit_applied': Bot,
};

function describeActivity(item) {
  const actor = item.actor?.name || 'System';
  const m = item.meta || {};
  switch (item.type) {
    case 'member.joined':
      return `${actor} joined the room`;
    case 'member.left':
      return `${actor} left the room`;
    case 'member.kicked':
      return `${actor} removed ${m.targetName || 'a member'}`;
    case 'member.role_changed':
      return `${actor} changed ${m.targetName || 'a member'}'s role to ${m.role || ''}`;
    case 'room.updated':
      return `${actor} updated room settings`;
    case 'file.created':
      return m.count > 1
        ? `${actor} created ${m.count} files`
        : `${actor} created ${m.path || 'a file'}`;
    case 'file.renamed':
      return `${actor} renamed ${m.oldPath || ''} to ${m.path || ''}`;
    case 'file.moved':
      return `${actor} moved ${m.path || 'an item'}`;
    case 'file.deleted':
      return `${actor} deleted ${m.path || 'an item'}`;
    case 'run.started':
      return `${actor} ran ${m.filePath || 'code'} (${m.language || ''})`;
    case 'debug.started':
      return `${actor} started debugging ${m.entryPath || ''}`;
    case 'debug.ended':
      return `Debug session ended (${m.reason || 'stopped'})`;
    case 'snapshot.created':
      return `${actor} saved snapshot "${m.label || ''}"`;
    case 'snapshot.restored':
      return `${actor} restored "${m.label || ''}"`;
    case 'ai.edit_applied':
      return `${actor} applied AI suggestion to ${m.filePath || ''}`;
    default:
      return `${actor} performed ${item.type}`;
  }
}

function formatRelative(dateStr) {
  const sec = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function getDayGroup(dateStr) {
  const d = new Date(dateStr);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  return d.toLocaleDateString();
}

export function ActivityPanel({ room }) {
  const roomId = room.roomId;
  const socketStatus = useRoomStore((state) => state.socketStatus);
  const files = useFileStore((state) => state.files);
  const openFile = useFileStore((state) => state.openFile);

  const activities = useActivityStore((state) => state.activities);
  const hasMore = useActivityStore((state) => state.hasMore);
  const isLoading = useActivityStore((state) => state.isLoading);
  const category = useActivityStore((state) => state.category);
  const setCategory = useActivityStore((state) => state.setCategory);
  const fetchActivity = useActivityStore((state) => state.fetchActivity);
  const applyActivityNew = useActivityStore((state) => state.applyActivityNew);

  useEffect(() => {
    if (!roomId) return undefined;
    fetchActivity(roomId, { reset: true });
    return () => useActivityStore.getState().resetActivityState();
  }, [roomId, category, fetchActivity]);

  useEffect(() => {
    if (!roomId || socketStatus === 'disconnected') return undefined;
    const socket = getSocket();
    if (!socket) return undefined;

    const onNew = (payload) => {
      if (payload?.roomId === roomId) {
        applyActivityNew(payload);
      }
    };
    socket.on('activity:new', onNew);
    return () => socket.off('activity:new', onNew);
  }, [roomId, socketStatus, applyActivityNew]);

  const handleItemClick = (item) => {
    const filePath = item.meta?.path || item.meta?.filePath || item.meta?.entryPath;
    if (!filePath) return;
    const target = files.find((f) => f.type === 'file' && f.path === filePath);
    if (target) openFile(target._id);
  };

  let lastGroup = '';

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex flex-wrap gap-1 border-b border-border-default/80 p-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setCategory(f.id)}
            className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
              category === f.id
                ? 'bg-indigo-600 text-white'
                : 'bg-surface-2 text-content-muted hover:bg-hover'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {isLoading && activities.length === 0 ? (
          [1, 2, 3].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-surface-2" />
          ))
        ) : activities.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
            <ActivityIcon className="h-6 w-6 text-content-subtle" />
            <p className="text-sm font-medium text-content-muted">No activity yet</p>
          </div>
        ) : (
          activities.map((item) => {
            const group = getDayGroup(item.createdAt);
            const showHeader = group !== lastGroup;
            lastGroup = group;
            const Icon = TYPE_ICONS[item.type] || ActivityIcon;

            return (
              <div key={item._id}>
                {showHeader && (
                  <div className="my-1.5 text-[10px] font-semibold uppercase tracking-wider text-content-subtle">
                    {group}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => handleItemClick(item)}
                  className="flex w-full items-start gap-2 rounded-lg p-1.5 text-left text-xs transition-colors hover:bg-hover"
                >
                  <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-content">
                      {describeActivity(item)}
                    </p>
                    <span
                      title={new Date(item.createdAt).toLocaleString()}
                      className="text-[10px] text-content-subtle"
                    >
                      {formatRelative(item.createdAt)}
                    </span>
                  </div>
                </button>
              </div>
            );
          })
        )}

        {hasMore && (
          <button
            type="button"
            disabled={isLoading}
            onClick={() => fetchActivity(roomId, { reset: false })}
            className="w-full rounded-lg border border-border-strong py-1.5 text-xs text-content-muted hover:bg-hover"
          >
            {isLoading ? 'Loading...' : 'Load more'}
          </button>
        )}
      </div>
    </div>
  );
}
