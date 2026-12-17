import { Copy, FilePlus, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';

export function ContextMenu({
  position,
  item,
  isViewer,
  onClose,
  onNewFile,
  onNewFolder,
  onRename,
  onDelete,
  onCopyPath,
}) {
  const menuRef = useRef(null);

  useEffect(() => {
    if (!position) return undefined;

    const handleMouseDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        onClose();
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [position, onClose]);

  if (!position || !item) return null;

  const left = Math.min(position.x, window.innerWidth - 190);
  const top = Math.min(position.y, window.innerHeight - 210);

  return (
    <div
      ref={menuRef}
      role="menu"
      style={{ left, top }}
      className="fixed z-50 min-w-[175px] rounded-xl border border-border-default bg-elevated p-1 shadow-2xl shadow-black/20 dark:shadow-black/70"
    >
      {!isViewer && (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onNewFile(item.type === 'folder' ? item._id : item.parentId);
              onClose();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs text-content hover:bg-hover"
          >
            <FilePlus className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>New File</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onNewFolder(item.type === 'folder' ? item._id : item.parentId);
              onClose();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs text-content hover:bg-hover"
          >
            <FolderPlus className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
            <span>New Folder</span>
          </button>
          <div className="my-1 border-t border-border-default" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRename(item);
              onClose();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs text-content hover:bg-hover"
          >
            <Pencil className="h-3.5 w-3.5 text-content-muted" aria-hidden="true" />
            <span>Rename</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDelete(item);
              onClose();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs text-danger hover:bg-danger/10"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete</span>
          </button>
          <div className="my-1 border-t border-border-default" />
        </>
      )}

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onCopyPath(item);
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs text-content hover:bg-hover"
      >
        <Copy className="h-3.5 w-3.5 text-content-muted" aria-hidden="true" />
        <span>Copy Path</span>
      </button>
    </div>
  );
}

