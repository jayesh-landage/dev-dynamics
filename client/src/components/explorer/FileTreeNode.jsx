import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { FileIcon } from './FileIcon.jsx';
import { InlineNameInput } from './InlineNameInput.jsx';

export function FileTreeNode({
  node,
  depth = 0,
  expandedSet,
  activeFileId,
  selectedNodeId,
  renamingId,
  creatingState,
  isViewer,
  canDropInto,
  onSelectNode,
  onOpenFile,
  onToggleFolder,
  onContextMenu,
  onCommitRename,
  onCancelRename,
  onCommitCreate,
  onCancelCreate,
  onMoveItem,
}) {
  const [isDragOver, setIsDragOver] = useState(false);

  const isFolder = node.type === 'folder';
  const isExpanded = isFolder && expandedSet.has(node._id);
  const isActive = !isFolder && activeFileId === node._id;
  const isSelected = selectedNodeId === node._id;
  const isRenaming = renamingId === node._id;
  const isCreatingInside = isFolder && creatingState?.parentId === node._id;

  const handleClick = () => {
    onSelectNode(node._id);
    if (isFolder) {
      onToggleFolder(node._id);
    } else {
      onOpenFile(node._id);
    }
  };

  const handleDragStart = (event) => {
    if (isViewer || isRenaming) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData('application/x-devdynamics-file-id', node._id);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (event) => {
    if (isViewer || !isFolder) return;
    const draggedId = event.dataTransfer.types.includes('application/x-devdynamics-file-id');
    if (!draggedId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = () => {
    if (isDragOver) setIsDragOver(false);
  };

  const handleDrop = (event) => {
    if (!isFolder || isViewer) return;
    event.preventDefault();
    event.stopPropagation();
    setIsDragOver(false);
    const draggedId = event.dataTransfer.getData('application/x-devdynamics-file-id');
    if (!draggedId || !canDropInto(draggedId, node._id)) return;
    onMoveItem(draggedId, node._id);
  };

  return (
    <div>
      <div
        role="treeitem"
        aria-expanded={isFolder ? isExpanded : undefined}
        aria-selected={isSelected || isActive}
        draggable={!isViewer && !isRenaming}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleClick}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onSelectNode(node._id);
          onContextMenu(e, node);
        }}
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
        className={`group flex h-7 cursor-pointer select-none items-center gap-1.5 rounded-md pr-2 text-xs transition-colors ${
          isDragOver
            ? 'bg-accent/20 ring-1 ring-accent'
            : isActive
              ? 'bg-accent/15 text-content font-medium'
              : isSelected
                ? 'bg-active/60 text-content'
                : 'text-content-muted hover:bg-hover hover:text-content'
        }`}
      >
        {isFolder ? (
          isExpanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-content-subtle" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-content-subtle" aria-hidden="true" />
          )
        ) : (
          <span className="w-3.5 shrink-0" />
        )}

        <FileIcon name={node.name} type={node.type} isOpen={isExpanded} className="h-3.5 w-3.5" />

        {isRenaming ? (
          <InlineNameInput
            initialValue={node.name}
            placeholder={isFolder ? 'folder-name' : 'filename.js'}
            onConfirm={(newName) => onCommitRename(node, newName)}
            onCancel={onCancelRename}
          />
        ) : (
          <span className="truncate">{node.name}</span>
        )}
      </div>

      {isFolder && (isExpanded || isCreatingInside) && (
        <div role="group">
          {isCreatingInside && (
            <div
              style={{ paddingLeft: `${(depth + 1) * 14 + 8}px` }}
              className="flex h-7 items-center gap-1.5 pr-2"
            >
              <span className="w-3.5 shrink-0" />
              <FileIcon name="" type={creatingState.type} className="h-3.5 w-3.5" />
              <InlineNameInput
                placeholder={creatingState.type === 'folder' ? 'folder-name' : 'filename.js'}
                onConfirm={(name) => onCommitCreate(name, creatingState.type, node._id)}
                onCancel={onCancelCreate}
              />
            </div>
          )}

          {node.children.map((child) => (
            <FileTreeNode
              key={child._id}
              node={child}
              depth={depth + 1}
              expandedSet={expandedSet}
              activeFileId={activeFileId}
              selectedNodeId={selectedNodeId}
              renamingId={renamingId}
              creatingState={creatingState}
              isViewer={isViewer}
              canDropInto={canDropInto}
              onSelectNode={onSelectNode}
              onOpenFile={onOpenFile}
              onToggleFolder={onToggleFolder}
              onContextMenu={onContextMenu}
              onCommitRename={onCommitRename}
              onCancelRename={onCancelRename}
              onCommitCreate={onCommitCreate}
              onCancelCreate={onCancelCreate}
              onMoveItem={onMoveItem}
            />
          ))}
        </div>
      )}
    </div>
  );
}

