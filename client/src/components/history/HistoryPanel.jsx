import { History, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { getSocket } from '../../services/socket.js';
import { useHistoryStore } from '../../store/historyStore.js';
import { useRoomStore } from '../../store/roomStore.js';
import { SnapshotViewer } from './SnapshotViewer.jsx';

function formatTimeAgo(dateStr) {
  if (!dateStr) return '';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function HistoryPanel({ room, ydoc }) {
  const roomId = room.roomId;
  const isViewer = room.myRole === 'viewer';
  const socketStatus = useRoomStore((state) => state.socketStatus);

  const snapshots = useHistoryStore((state) => state.snapshots);
  const isLoading = useHistoryStore((state) => state.isLoading);
  const isSaving = useHistoryStore((state) => state.isSaving);
  const fetchSnapshots = useHistoryStore((state) => state.fetchSnapshots);
  const createSnapshot = useHistoryStore((state) => state.createSnapshot);
  const applySnapshotCreated = useHistoryStore((state) => state.applySnapshotCreated);

  const [label, setLabel] = useState('');
  const [selectedSnapshot, setSelectedSnapshot] = useState(null);

  useEffect(() => {
    if (!roomId) return undefined;
    fetchSnapshots(roomId);
    return () => useHistoryStore.getState().resetHistoryState();
  }, [roomId, fetchSnapshots]);

  useEffect(() => {
    if (!roomId || socketStatus === 'disconnected') return undefined;
    const socket = getSocket();
    if (!socket) return undefined;

    const onCreated = (payload) => {
      if (payload?.roomId === roomId) {
        applySnapshotCreated(payload.snapshot);
      }
    };
    socket.on('snapshot:created', onCreated);
    return () => socket.off('snapshot:created', onCreated);
  }, [roomId, socketStatus, applySnapshotCreated]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (isViewer || isSaving) return;
    try {
      await createSnapshot(roomId, label.trim() || undefined);
      setLabel('');
      toast.success('Snapshot saved');
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to save snapshot');
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {!isViewer && (
        <form onSubmit={handleSave} className="flex gap-1.5 border-b border-border-default/80 p-2.5">
          <input
            type="text"
            value={label}
            maxLength={80}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Snapshot label (optional)..."
            aria-label="Snapshot label"
            className="min-w-0 flex-1 rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-content placeholder:text-content-subtle outline-none focus:border-accent"
          />
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
        </form>
      )}

      <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
        {isLoading && snapshots.length === 0 ? (
          [1, 2, 3].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-lg bg-surface-2" />
          ))
        ) : snapshots.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
            <History className="h-6 w-6 text-content-subtle" />
            <p className="text-sm font-medium text-content-muted">No snapshots yet</p>
            <p className="text-xs text-content-subtle">
              Save a manual snapshot or wait for automatic checkpoints.
            </p>
          </div>
        ) : (
          snapshots.map((snap) => (
            <button
              key={snap._id}
              type="button"
              onClick={() => setSelectedSnapshot(snap)}
              className="w-full rounded-lg border border-border-default bg-surface p-2.5 text-left transition-colors hover:border-accent/40 hover:bg-hover/70"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-content">
                  {snap.label}
                </span>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                    snap.kind === 'pre-restore'
                      ? 'bg-amber-500/15 text-amber-500'
                      : snap.kind === 'auto'
                      ? 'bg-surface-2 text-content-muted'
                      : 'bg-indigo-500/15 text-indigo-400'
                  }`}
                >
                  {snap.kind}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-content-subtle">
                <span>
                  {snap.createdBy?.name || 'System'} &middot; {formatTimeAgo(snap.createdAt)}
                </span>
                <span>
                  {snap.fileCount} files &middot; {formatBytes(snap.totalBytes)}
                </span>
              </div>
            </button>
          ))
        )}
      </div>

      {selectedSnapshot && (
        <SnapshotViewer
          isOpen={Boolean(selectedSnapshot)}
          onClose={() => setSelectedSnapshot(null)}
          room={room}
          snapshotSummary={selectedSnapshot}
          ydoc={ydoc}
        />
      )}
    </div>
  );
}
