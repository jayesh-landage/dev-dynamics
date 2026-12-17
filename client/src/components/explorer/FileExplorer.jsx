import {
  ChevronsDownUp,
  Download,
  FilePlus,
  FolderPlus,
  FolderTree,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { fileService } from '../../services/file.service.js';
import { useFileStore } from '../../store/fileStore.js';
import { buildFileTree, flattenVisibleTree, getDescendantIds } from '../../utils/fileTree.js';
import { ConfirmDialog } from '../ui/ConfirmDialog.jsx';
import { Tooltip } from '../ui/Tooltip.jsx';
import { ContextMenu } from './ContextMenu.jsx';
import { FileIcon } from './FileIcon.jsx';
import { FileTreeNode } from './FileTreeNode.jsx';
import { InlineNameInput } from './InlineNameInput.jsx';

export function FileExplorer({ room }) {
  const roomId = room.roomId;
  const isViewer = room.myRole === 'viewer';

  const files = useFileStore((state) => state.files);
  const isLoading = useFileStore((state) => state.isLoading);
  const activeFileId = useFileStore((state) => state.activeFileId);
  const selectedNodeId = useFileStore((state) => state.selectedNodeId);
  const expandedFolderIds = useFileStore((state) => state.expandedFolderIds);

  const fetchFiles = useFileStore((state) => state.fetchFiles);
  const createItem = useFileStore((state) => state.createItem);
  const renameOrMoveItem = useFileStore((state) => state.renameOrMoveItem);
  const deleteItem = useFileStore((state) => state.deleteItem);
  const openFile = useFileStore((state) => state.openFile);
  const toggleFolder = useFileStore((state) => state.toggleFolder);
  const collapseAll = useFileStore((state) => state.collapseAll);
  const setSelectedNode = useFileStore((state) => state.setSelectedNode);

  const [creatingState, setCreatingState] = useState(null); // { type: 'file'|'folder', parentId: string|null }
  const [renamingId, setRenamingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isRootDragOver, setIsRootDragOver] = useState(false);
  const [contextMenu, setContextMenu] = useState(null); // { position: { x, y }, item }

  useEffect(() => {
    fetchFiles(roomId).catch((error) => {
      toast.error(error.response?.data?.message || 'Failed to load files');
    });
  }, [roomId, fetchFiles]);

  const expandedSet = useMemo(() => new Set(expandedFolderIds), [expandedFolderIds]);
  const treeNodes = useMemo(() => buildFileTree(files), [files]);
  const visibleNodes = useMemo(
    () => flattenVisibleTree(treeNodes, expandedSet),
    [treeNodes, expandedSet]
  );

  const getCreationParentId = useCallback(() => {
    if (!selectedNodeId) return null;
    const selected = files.find((f) => f._id === selectedNodeId);
    if (!selected) return null;
    return selected.type === 'folder' ? selected._id : selected.parentId || null;
  }, [selectedNodeId, files]);

  const startCreate = useCallback(
    (type, explicitParentId = undefined) => {
      if (isViewer) return;
      const parentId = explicitParentId !== undefined ? explicitParentId : getCreationParentId();
      if (parentId && !expandedSet.has(parentId)) {
        toggleFolder(parentId);
      }
      setRenamingId(null);
      setCreatingState({ type, parentId });
    },
    [isViewer, getCreationParentId, expandedSet, toggleFolder]
  );

  const handleCommitCreate = async (name, type, parentId) => {
    setCreatingState(null);
    try {
      await createItem(roomId, { name, type, parentId });
    } catch (error) {
      toast.error(error.response?.data?.message || `Failed to create ${type}`);
    }
  };

  const handleCommitRename = async (node, newName) => {
    setRenamingId(null);
    if (newName === node.name) return;
    try {
      await renameOrMoveItem(roomId, node._id, { name: newName });
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to rename');
    }
  };

  const canDropInto = useCallback(
    (draggedId, targetFolderId) => {
      const dragged = files.find((f) => f._id === draggedId);
      if (!dragged) return false;
      if ((dragged.parentId || null) === (targetFolderId || null)) return false;
      if (draggedId === targetFolderId) return false;
      if (dragged.type === 'folder' && targetFolderId) {
        const descendants = getDescendantIds(files, draggedId);
        if (descendants.has(targetFolderId)) return false;
      }
      return true;
    },
    [files]
  );

  const handleMoveItem = async (fileId, targetParentId) => {
    try {
      await renameOrMoveItem(roomId, fileId, { parentId: targetParentId });
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to move item');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteItem(roomId, deleteTarget._id);
      setDeleteTarget(null);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to delete');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDownloadZip = async () => {
    setIsDownloading(true);
    try {
      await fileService.downloadZip(roomId, room.name);
      toast.success('Project ZIP downloaded');
    } catch {
      toast.error('Failed to download ZIP');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleTreeKeyDown = (event) => {
    if (creatingState || renamingId) return;
    if (visibleNodes.length === 0) return;

    const currentIndex = visibleNodes.findIndex((n) => n._id === selectedNodeId);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = visibleNodes[Math.min(currentIndex + 1, visibleNodes.length - 1)];
      if (next) setSelectedNode(next._id);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = visibleNodes[Math.max(currentIndex - 1, 0)];
      if (prev) setSelectedNode(prev._id);
    } else if (event.key === 'Enter' && currentIndex >= 0) {
      event.preventDefault();
      const node = visibleNodes[currentIndex];
      if (node.type === 'folder') toggleFolder(node._id);
      else openFile(node._id);
    } else if (event.key === 'F2' && !isViewer && currentIndex >= 0) {
      event.preventDefault();
      setRenamingId(visibleNodes[currentIndex]._id);
    } else if (event.key === 'Delete' && !isViewer && currentIndex >= 0) {
      event.preventDefault();
      setDeleteTarget(visibleNodes[currentIndex]);
    }
  };

  return (
    <div className="flex h-full flex-col bg-surface/60">
      <div className="flex items-center justify-between border-b border-border-default px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-content-muted">
          <FolderTree className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          <span>Files</span>
        </div>

        <div className="flex items-center gap-0.5">
          {!isViewer && (
            <>
              <Tooltip content="New File" position="bottom">
                <button
                  type="button"
                  onClick={() => startCreate('file')}
                  aria-label="New File"
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-content-muted hover:bg-hover hover:text-content"
                >
                  <FilePlus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </Tooltip>
              <Tooltip content="New Folder" position="bottom">
                <button
                  type="button"
                  onClick={() => startCreate('folder')}
                  aria-label="New Folder"
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-content-muted hover:bg-hover hover:text-content"
                >
                  <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </Tooltip>
            </>
          )}

          <Tooltip content="Collapse All" position="bottom">
            <button
              type="button"
              onClick={collapseAll}
              aria-label="Collapse All"
              className="inline-flex h-6 w-6 items-center justify-center rounded text-content-muted hover:bg-hover hover:text-content"
            >
              <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </Tooltip>

          <Tooltip content="Download ZIP" position="bottom">
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={isDownloading}
              aria-label="Download ZIP"
              className="inline-flex h-6 w-6 items-center justify-center rounded text-content-muted hover:bg-hover hover:text-content disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </Tooltip>
        </div>
      </div>

      <div
        role="tree"
        aria-label="Workspace file explorer"
        tabIndex={0}
        onKeyDown={handleTreeKeyDown}
        onDragOver={(e) => {
          if (isViewer) return;
          if (e.dataTransfer.types.includes('application/x-devdynamics-file-id')) {
            e.preventDefault();
            if (!isRootDragOver) setIsRootDragOver(true);
          }
        }}
        onDragLeave={() => {
          if (isRootDragOver) setIsRootDragOver(false);
        }}
        onDrop={(e) => {
          if (isViewer) return;
          e.preventDefault();
          setIsRootDragOver(false);
          const draggedId = e.dataTransfer.getData('application/x-devdynamics-file-id');
          if (draggedId && canDropInto(draggedId, null)) {
            handleMoveItem(draggedId, null);
          }
        }}
        className={`flex-1 overflow-y-auto p-1.5 outline-none transition-colors ${
          isRootDragOver ? 'bg-indigo-500/10 ring-1 ring-inset ring-indigo-500/40' : ''
        }`}
      >
        {isLoading && files.length === 0 ? (
          <div className="space-y-1.5 p-2" aria-label="Loading files">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-6 animate-pulse rounded bg-surface-2" />
            ))}
          </div>
        ) : files.length === 0 && !creatingState ? (
          <div className="flex h-full flex-col items-center justify-center p-4 text-center">
            <p className="text-xs text-content-muted">No files yet. Create your first file.</p>
            {!isViewer && (
              <button
                type="button"
                onClick={() => startCreate('file', null)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-2 px-3 py-1.5 text-xs font-medium text-content hover:bg-hover"
              >
                <FilePlus className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>New File</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {creatingState && creatingState.parentId === null && (
              <div className="flex h-7 items-center gap-1.5 px-2">
                <span className="w-3.5 shrink-0" />
                <FileIcon name="" type={creatingState.type} className="h-3.5 w-3.5" />
                <InlineNameInput
                  placeholder={creatingState.type === 'folder' ? 'folder-name' : 'filename.js'}
                  onConfirm={(name) => handleCommitCreate(name, creatingState.type, null)}
                  onCancel={() => setCreatingState(null)}
                />
              </div>
            )}

            {treeNodes.map((node) => (
              <FileTreeNode
                key={node._id}
                node={node}
                depth={0}
                expandedSet={expandedSet}
                activeFileId={activeFileId}
                selectedNodeId={selectedNodeId}
                renamingId={renamingId}
                creatingState={creatingState}
                isViewer={isViewer}
                canDropInto={canDropInto}
                onSelectNode={setSelectedNode}
                onOpenFile={openFile}
                onToggleFolder={toggleFolder}
                onContextMenu={(e, item) =>
                  setContextMenu({ position: { x: e.clientX, y: e.clientY }, item })
                }
                onCommitRename={handleCommitRename}
                onCancelRename={() => setRenamingId(null)}
                onCommitCreate={handleCommitCreate}
                onCancelCreate={() => setCreatingState(null)}
                onMoveItem={handleMoveItem}
              />
            ))}
          </>
        )}
      </div>

      <ContextMenu
        position={contextMenu?.position}
        item={contextMenu?.item}
        isViewer={isViewer}
        onClose={() => setContextMenu(null)}
        onNewFile={(parentId) => startCreate('file', parentId)}
        onNewFolder={(parentId) => startCreate('folder', parentId)}
        onRename={(item) => setRenamingId(item._id)}
        onDelete={(item) => setDeleteTarget(item)}
        onCopyPath={async (item) => {
          try {
            await navigator.clipboard.writeText(item.path);
            toast.success('Path copied');
          } catch {
            toast.error('Failed to copy path');
          }
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={deleteTarget?.type === 'folder' ? 'Delete folder' : 'Delete file'}
        description={
          deleteTarget?.type === 'folder'
            ? `Delete folder "${deleteTarget.name}" and all files and subfolders inside it? This cannot be undone.`
            : `Delete "${deleteTarget?.name}"? This cannot be undone.`
        }
        confirmLabel="Delete"
        isLoading={isDeleting}
      />
    </div>
  );
}

