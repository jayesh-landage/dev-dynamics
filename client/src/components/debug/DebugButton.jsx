import { Bug, Loader2 } from 'lucide-react';
import { Tooltip } from '../ui/Tooltip.jsx';

export function DebugButton({
  language,
  isViewer,
  isRecording,
  isConnected,
  hasActiveFile,
  onDebug,
}) {
  const isSupported = language === 'javascript' || language === 'python';
  const disabled = isViewer || isRecording || !isConnected || !hasActiveFile || !isSupported;

  let tooltip = 'Debug active file (F5)';
  if (isViewer) tooltip = 'Viewers cannot start debugging';
  else if (!isConnected) tooltip = 'Disconnected from server';
  else if (!hasActiveFile) tooltip = 'Open a file to debug';
  else if (!isSupported) tooltip = 'Debugging supports JavaScript and Python. Use Run for other languages.';
  else if (isRecording) tooltip = 'Recording execution trace...';

  return (
    <Tooltip content={tooltip} position="bottom">
      <span>
        <button
          type="button"
          disabled={disabled}
          onClick={onDebug}
          aria-label={isRecording ? 'Recording debug trace' : 'Debug code'}
          className="inline-flex min-h-[28px] items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300 shadow-sm hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
        >
          {isRecording ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Bug className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{isRecording ? 'Debugging...' : 'Debug'}</span>
        </button>
      </span>
    </Tooltip>
  );
}
