import { Bug, FileCode2, Terminal, TextSelect, X } from 'lucide-react';

export function ContextChips({
  activeFile,
  selection,
  hasLastRun,
  debugStep,
  includeCurrentFile,
  includeSelection,
  includeLastRun,
  includeDebugState,
  onToggleCurrentFile,
  onToggleSelection,
  onToggleLastRun,
  onToggleDebugState,
}) {
  if (!activeFile && !selection && !hasLastRun && debugStep === null) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 pb-1.5">
      {activeFile && (
        <button
          type="button"
          onClick={onToggleCurrentFile}
          title={includeCurrentFile ? 'Remove current file from context' : 'Include current file'}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
            includeCurrentFile
              ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200'
              : 'border-border-default bg-surface text-content-subtle line-through'
          }`}
        >
          <FileCode2 className="h-3 w-3" />
          <span className="max-w-[120px] truncate font-mono">{activeFile.name}</span>
          {includeCurrentFile && <X className="h-2.5 w-2.5 opacity-70" />}
        </button>
      )}

      {selection && (
        <button
          type="button"
          onClick={onToggleSelection}
          title={includeSelection ? 'Remove selection from context' : 'Include selection'}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
            includeSelection
              ? 'border-violet-500/40 bg-violet-500/15 text-violet-200'
              : 'border-border-default bg-surface text-content-subtle line-through'
          }`}
        >
          <TextSelect className="h-3 w-3" />
          <span>
            Lines {selection.startLine}-{selection.endLine}
          </span>
          {includeSelection && <X className="h-2.5 w-2.5 opacity-70" />}
        </button>
      )}

      {hasLastRun && (
        <button
          type="button"
          onClick={onToggleLastRun}
          title={includeLastRun ? 'Exclude last run output' : 'Include last run output'}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
            includeLastRun
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
              : 'border-border-default bg-surface text-content-subtle line-through'
          }`}
        >
          <Terminal className="h-3 w-3" />
          <span>Last run output</span>
          {includeLastRun && <X className="h-2.5 w-2.5 opacity-70" />}
        </button>
      )}

      {debugStep !== null && debugStep !== undefined && (
        <button
          type="button"
          onClick={onToggleDebugState}
          title={includeDebugState ? 'Exclude debugger state' : 'Include debugger state'}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
            includeDebugState
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
              : 'border-border-default bg-surface text-content-subtle line-through'
          }`}
        >
          <Bug className="h-3 w-3" />
          <span>Debugger state (step {debugStep + 1})</span>
          {includeDebugState && <X className="h-2.5 w-2.5 opacity-70" />}
        </button>
      )}
    </div>
  );
}
