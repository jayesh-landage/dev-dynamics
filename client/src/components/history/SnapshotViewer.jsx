import { DiffEditor } from '@monaco-editor/react';
import { Download, FileCode2, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../services/api.js';
import { snapshotService } from '../../services/snapshot.service.js';
import { useAuthStore } from '../../store/authStore.js';
import { useFileStore } from '../../store/fileStore.js';
import { useHistoryStore } from '../../store/historyStore.js';
import { useThemeStore } from '../../store/themeStore.js';
import { getMonacoLanguage } from '../../utils/monacoLanguages.js';
import { ConfirmDialog } from '../ui/ConfirmDialog.jsx';
import { Modal } from '../ui/Modal.jsx';

export function SnapshotViewer({
  isOpen,
  onClose,
  room,
  snapshotSummary,
  ydoc,
}) {
  const roomId = room.roomId;
  const isOwner = room.myRole === 'owner';
  const isViewer = room.myRole === 'viewer';
  const user = useAuthStore((state) => state.user);
  const currentUserId = user?._id || user?.id;
  const appResolvedTheme = useThemeStore((state) => state.resolvedTheme);

  const liveFiles = useFileStore((state) => state.files);
  const removeSnapshotLocal = useHistoryStore((state) => state.removeSnapshotLocal);

  const [snapshot, setSnapshot] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedPath, setSelectedPath] = useState('');
  const [confirmState, setConfirmState] = useState(null); // { mode: 'replace'|'files', paths?: string[] }
  const [isRestoring, setIsRestoring] = useState(false);

  useEffect(() => {
    if (!isOpen || !snapshotSummary?._id) return undefined;
    let active = true;
    setIsLoading(true);
    snapshotService
      .getSnapshot(roomId, snapshotSummary._id)
      .then((full) => {
        if (!active) return;
        setSnapshot(full);
        const firstFile = full.files.find((f) => f.type === 'file');
        setSelectedPath(firstFile?.path || '');
      })
      .catch(() => {
        toast.error('Failed to load snapshot');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, roomId, snapshotSummary?._id]);

  const diffEntries = useMemo(() => {
    if (!snapshot) return [];
    const liveMap = new Map(
      liveFiles
        .filter((f) => f.type === 'file')
        .map((f) => {
          const content = ydoc ? ydoc.getText(`file:${f._id}`).toString() : '';
          return [f.path, { ...f, content }];
        })
    );

    const snapFiles = snapshot.files.filter((f) => f.type === 'file');
    const snapMap = new Map(snapFiles.map((f) => [f.path, f]));
    const allPaths = [...new Set([...snapMap.keys(), ...liveMap.keys()])].sort();

    return allPaths.map((p) => {
      const sFile = snapMap.get(p);
      const lFile = liveMap.get(p);
      let status = 'unchanged';
      if (sFile && !lFile) status = 'removed'; // exists in snapshot, deleted in current
      else if (!sFile && lFile) status = 'added'; // added after snapshot
      else if (sFile && lFile && (sFile.content || '') !== (lFile.content || '')) {
        status = 'modified';
      }

      return {
        path: p,
        language: sFile?.language || lFile?.language || 'plaintext',
        snapshotContent: sFile?.content || '',
        currentContent: lFile?.content || '',
        inSnapshot: Boolean(sFile),
        status,
      };
    });
  }, [snapshot, liveFiles, ydoc]);

  const activeEntry = diffEntries.find((d) => d.path === selectedPath) || diffEntries[0];
  const canDelete =
    !isViewer && (isOwner || snapshot?.createdBy?._id === currentUserId);

  const handleDownload = async () => {
    try {
      const res = await api.get(`/rooms/${roomId}/snapshots/${snapshotSummary._id}/download`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${snapshotSummary.label.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'snapshot'}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Failed to download snapshot ZIP');
    }
  };

  const handleConfirmRestore = async () => {
    if (!confirmState) return;
    setIsRestoring(true);
    try {
      await snapshotService.restoreSnapshot(roomId, snapshotSummary._id, confirmState);
      toast.success(`Restored to "${snapshotSummary.label}". You can undo this from History.`);
      setConfirmState(null);
      onClose();
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Restore failed');
    } finally {
      setIsRestoring(false);
    }
  };

  const handleDelete = async () => {
    try {
      await snapshotService.deleteSnapshot(roomId, snapshotSummary._id);
      removeSnapshotLocal(snapshotSummary._id);
      toast.success('Snapshot deleted');
      onClose();
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to delete snapshot');
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={`Snapshot: ${snapshotSummary?.label || ''}`}
        size="xl"
      >
        {isLoading || !snapshot ? (
          <div className="py-12 text-center text-sm text-content-muted">Loading snapshot...</div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default pb-2">
              <span className="text-xs text-content-muted">
                Comparing snapshot (left) vs current live workspace (right)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-surface-2 px-2.5 py-1 text-xs text-content hover:bg-active"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download ZIP
                </button>
                {!isViewer && activeEntry?.inSnapshot && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({ mode: 'files', paths: [activeEntry.path] })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore this file
                  </button>
                )}
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => setConfirmState({ mode: 'replace' })}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore whole project
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={handleDelete}
                    aria-label="Delete snapshot"
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid h-[420px] grid-cols-1 gap-3 md:grid-cols-4">
              <div className="overflow-y-auto rounded-lg border border-border-default bg-app-bg/60 p-1.5 space-y-1">
                {diffEntries.map((entry) => (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => setSelectedPath(entry.path)}
                    className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left font-mono text-[11px] ${
                      activeEntry?.path === entry.path
                        ? 'bg-indigo-600/25 text-indigo-200'
                        : 'text-content-muted hover:bg-hover/70'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 text-content-muted" />
                      <span className="truncate">{entry.path}</span>
                    </span>
                    {entry.status !== 'unchanged' && (
                      <span
                        className={`shrink-0 rounded px-1 text-[9px] uppercase ${
                          entry.status === 'modified'
                            ? 'bg-amber-500/20 text-amber-300'
                            : entry.status === 'removed'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {entry.status === 'removed' ? 'del' : entry.status === 'added' ? 'new' : 'mod'}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              <div className="overflow-hidden rounded-lg border border-border-default md:col-span-3">
                {activeEntry ? (
                  <DiffEditor
                    height="100%"
                    theme={appResolvedTheme === 'light' ? 'light' : 'vs-dark'}
                    language={getMonacoLanguage(activeEntry.language)}
                    original={activeEntry.snapshotContent}
                    modified={activeEntry.currentContent}
                    options={{
                      readOnly: true,
                      minimap: { enabled: false },
                      renderSideBySide: true,
                      fontSize: 12,
                    }}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-content-subtle">
                    No files in this snapshot
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={handleConfirmRestore}
        title={
          confirmState?.mode === 'files'
            ? `Restore "${confirmState.paths?.[0]}"?`
            : `Restore whole project to "${snapshotSummary?.label}"?`
        }
        description="A pre-restore snapshot of your current workspace will be saved automatically so you can undo this restore anytime."
        confirmLabel="Restore"
        isLoading={isRestoring}
      />
    </>
  );
}
