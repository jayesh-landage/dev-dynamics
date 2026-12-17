import { Trash2, X } from 'lucide-react';
import { useFileStore } from '../../store/fileStore.js';
import { revealLineInActiveEditor } from '../../utils/editorBridge.js';

export function BreakpointsPanel({
  breakpoints,
  isViewer,
  onToggleEnabled,
  onRemove,
  onClearAll,
}) {
  const files = useFileStore((state) => state.files);
  const activeFileId = useFileStore((state) => state.activeFileId);
  const openFile = useFileStore((state) => state.openFile);

  const handleJump = (bp) => {
    const switching = activeFileId !== bp.fileId;
    openFile(bp.fileId);
    setTimeout(
      () => {
        revealLineInActiveEditor(bp.line);
      },
      switching ? 120 : 15
    );
  };

  return (
    <div className="flex h-full flex-col overflow-hidden p-2">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-content-muted">
          Breakpoints ({breakpoints.length})
        </span>
        {!isViewer && breakpoints.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-content-muted hover:bg-hover hover:text-rose-300"
          >
            <Trash2 className="h-3 w-3" />
            Remove all
          </button>
        )}
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto">
        {breakpoints.length === 0 ? (
          <p className="text-xs text-content-subtle">
            Click the editor gutter or press F9 to toggle a breakpoint.
          </p>
        ) : (
          breakpoints.map((bp) => {
            const file = files.find((f) => f._id === bp.fileId);
            const pathLabel = file?.path || 'unknown';
            return (
              <div
                key={bp.id}
                className="flex items-center justify-between gap-2 rounded border border-border-default/80 bg-app-bg/60 px-2 py-1 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={bp.enabled !== false}
                    disabled={isViewer}
                    onChange={() => onToggleEnabled(bp.id)}
                    aria-label={`Toggle breakpoint ${pathLabel}:${bp.line}`}
                    className="h-3.5 w-3.5 accent-rose-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleJump(bp)}
                    className="truncate font-mono text-[11px] text-content hover:text-indigo-300"
                  >
                    {pathLabel}:{bp.line}
                  </button>
                </div>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => onRemove(bp.id)}
                    aria-label={`Remove breakpoint ${pathLabel}:${bp.line}`}
                    className="text-content-subtle hover:text-rose-300"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
