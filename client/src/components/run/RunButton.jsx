import { Loader2, Play } from 'lucide-react';
import { Tooltip } from '../ui/Tooltip.jsx';

const SUPPORTED_BROWSER_RUN_LANGUAGES = new Set(['javascript', 'python']);

export function RunButton({ language, isViewer, isRunning, isConnected, hasActiveFile, onRun }) {
  const isSupported = !language || SUPPORTED_BROWSER_RUN_LANGUAGES.has(language);
  const disabled = isViewer || isRunning || !isConnected || !hasActiveFile || !isSupported;

  let tooltip = 'Run active file (Ctrl/Cmd+Enter)';
  if (isViewer) tooltip = 'Viewers cannot run code';
  else if (!isConnected) tooltip = 'Disconnected from server';
  else if (!hasActiveFile) tooltip = 'Open a file to run';
  else if (!isSupported) {
    tooltip = 'Browser run supports JavaScript and Python. Other languages need a code execution server.';
  } else if (isRunning) {
    tooltip = 'Execution in progress...';
  }

  return (
    <Tooltip content={tooltip} position="bottom">
      <span>
        <button
          type="button"
          disabled={disabled}
          onClick={onRun}
          aria-label={isRunning ? 'Running code' : 'Run code'}
          className="inline-flex min-h-[28px] items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500 active:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
        >
          {isRunning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          )}
          <span>{isRunning ? 'Running...' : 'Run'}</span>
        </button>
      </span>
    </Tooltip>
  );
}
