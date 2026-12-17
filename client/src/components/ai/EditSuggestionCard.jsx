import { DiffEditor } from '@monaco-editor/react';
import { AlertTriangle, Check, FilePlus2, RotateCcw, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { useAIStore } from '../../store/aiStore.js';
import { useEditorStore } from '../../store/editorStore.js';
import { useFileStore } from '../../store/fileStore.js';
import { useThemeStore } from '../../store/themeStore.js';
import { applySuggestionToEditor, checkEditStale } from '../../utils/applyEdit.js';
import { getMonacoLanguage } from '../../utils/monacoLanguages.js';
import { resolveMonacoTheme } from '../../utils/monacoThemes.js';

export function EditSuggestionCard({ roomId, edit, isViewer, onReAsk }) {
  const setEditStatus = useAIStore((state) => state.setEditStatus);
  const files = useFileStore((state) => state.files);
  const editorTheme = useEditorStore((state) => state.theme);
  const matchAppTheme = useEditorStore((state) => state.matchAppTheme);
  const appResolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const diffTheme = resolveMonacoTheme({
    theme: editorTheme,
    matchAppTheme,
    appResolvedTheme,
  });

  const [isApplying, setIsApplying] = useState(false);
  const [staleWarning, setStaleWarning] = useState(false);
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [undoFn, setUndoFn] = useState(null);

  const targetFile = files.find(
    (f) => f.type === 'file' && (f._id === edit.fileId || f.path === edit.filePath)
  );
  const language = getMonacoLanguage(targetFile?.language || 'javascript');
  const isApplied = edit.status === 'applied';
  const isDismissed = edit.status === 'dismissed';

  const performApply = async () => {
    setIsApplying(true);
    try {
      const res = await applySuggestionToEditor(roomId, edit);
      if (!res.ok) {
        toast.error(res.message || 'Failed to apply edit');
        return;
      }
      setUndoFn(() => res.undo || null);
      setStaleWarning(false);
      setConfirmCreate(false);
      await setEditStatus(roomId, edit.editId, 'applied');
      toast.success(`Applied suggestion to ${edit.filePath}`);
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to apply suggestion');
    } finally {
      setIsApplying(false);
    }
  };

  const handleApplyClick = async () => {
    if (isViewer || isApplying) return;

    if (edit.createFile && !confirmCreate) {
      setConfirmCreate(true);
      return;
    }

    const check = await checkEditStale(edit);
    if (check.missing) {
      toast.error(`File "${edit.filePath}" was deleted or renamed.`);
      return;
    }
    if (check.stale) {
      setStaleWarning(true);
      return;
    }

    await performApply();
  };

  const handleDismiss = async () => {
    try {
      await setEditStatus(roomId, edit.editId, 'dismissed');
    } catch {
      toast.error('Failed to dismiss suggestion');
    }
  };

  const handleUndo = () => {
    if (undoFn) {
      undoFn();
      setUndoFn(null);
      toast('Reverted applied edit');
    }
  };

  return (
    <div className="my-2 overflow-hidden rounded-lg border border-border-default bg-app-bg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default bg-surface/70 px-3 py-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-medium text-content">
            {edit.createFile ? (
              <FilePlus2 className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
            )}
            <span className="truncate font-mono">{edit.filePath}</span>
            {!edit.createFile && (
              <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-content-muted">
                L{edit.startLine}-{edit.endLine}
              </span>
            )}
          </div>
          {edit.description && (
            <p className="mt-0.5 text-[11px] text-content-muted">{edit.description}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {isApplied ? (
            <>
              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                <Check className="h-3 w-3" />
                Applied
              </span>
              {undoFn && !isViewer && (
                <button
                  type="button"
                  onClick={handleUndo}
                  className="inline-flex items-center gap-1 rounded border border-border-strong bg-surface-2 px-2 py-0.5 text-[11px] text-content hover:bg-active"
                >
                  <RotateCcw className="h-3 w-3" />
                  Undo
                </button>
              )}
            </>
          ) : isDismissed ? (
            <span className="rounded bg-surface-2 px-2 py-0.5 text-[11px] text-content-subtle">
              Dismissed
            </span>
          ) : (
            !isViewer && (
              <>
                <button
                  type="button"
                  disabled={isApplying}
                  onClick={handleApplyClick}
                  className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Check className="h-3 w-3" />
                  <span>{confirmCreate ? 'Confirm create' : 'Apply'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="inline-flex items-center gap-1 rounded border border-border-strong bg-surface-2 px-2 py-1 text-[11px] text-content-muted hover:bg-active"
                >
                  <X className="h-3 w-3" />
                  <span>Dismiss</span>
                </button>
              </>
            )
          )}
        </div>
      </div>

      {staleWarning && (
        <div className="border-b border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <div className="flex items-center gap-1.5 font-medium">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>This code changed since the suggestion.</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={performApply}
              className="rounded bg-amber-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-amber-500"
            >
              Apply anyway
            </button>
            {onReAsk && (
              <button
                type="button"
                onClick={() => onReAsk(edit)}
                className="rounded border border-amber-500/40 bg-surface px-2 py-0.5 text-[11px] text-amber-200 hover:bg-hover"
              >
                Re-ask AI
              </button>
            )}
            <button
              type="button"
              onClick={() => setStaleWarning(false)}
              className="rounded border border-border-strong bg-surface px-2 py-0.5 text-[11px] text-content-muted hover:bg-hover"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="h-40 w-full">
        <DiffEditor
          height="100%"
          theme={diffTheme}
          language={language}
          original={edit.originalText || ''}
          modified={edit.newText || ''}
          options={{
            readOnly: true,
            renderSideBySide: false,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            lineNumbersMinChars: 3,
            fontSize: 11,
            folding: false,
          }}
        />
      </div>
    </div>
  );
}
