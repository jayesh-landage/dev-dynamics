import { X } from 'lucide-react';
import { useFileStore } from '../../store/fileStore.js';
import { FileIcon } from '../explorer/FileIcon.jsx';

export function EditorTabs() {
  const files = useFileStore((state) => state.files);
  const openTabIds = useFileStore((state) => state.openTabIds);
  const activeFileId = useFileStore((state) => state.activeFileId);
  const setActiveFile = useFileStore((state) => state.setActiveFile);
  const closeTab = useFileStore((state) => state.closeTab);

  if (openTabIds.length === 0) {
    return null;
  }

  const fileMap = new Map(files.map((f) => [f._id, f]));

  return (
    <div
      role="tablist"
      aria-label="Open files"
      className="flex items-center overflow-x-auto border-b border-border-default bg-app-bg"
    >
      {openTabIds.map((fileId) => {
        const file = fileMap.get(fileId);
        if (!file) return null;
        const isActive = fileId === activeFileId;

        return (
          <div
            key={fileId}
            role="tab"
            aria-selected={isActive}
            onClick={() => setActiveFile(fileId)}
            onAuxClick={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                closeTab(fileId);
              }
            }}
            className={`group flex h-9 shrink-0 cursor-pointer items-center gap-2 border-r border-border-default px-3 text-xs transition-colors ${
              isActive
                ? 'border-t-2 border-t-accent bg-surface text-content font-medium'
                : 'border-t-2 border-t-transparent bg-app-bg text-content-muted hover:bg-hover/60 hover:text-content'
            }`}
          >
            <FileIcon name={file.name} type="file" className="h-3.5 w-3.5" />
            <span className="max-w-[140px] truncate font-mono">{file.name}</span>
            <button
              type="button"
              aria-label={`Close ${file.name}`}
              onClick={(e) => {
                e.stopPropagation();
                closeTab(fileId);
              }}
              className={`inline-flex h-4 w-4 items-center justify-center rounded text-content-subtle hover:bg-active hover:text-content ${
                isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              }`}
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

