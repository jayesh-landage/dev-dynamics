import {
  AlertTriangle,
  Check,
  Copy,
  Eraser,
  Lock,
  MessageSquarePlus,
  Play,
  RotateCcw,
  Terminal,
} from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { useRunStore } from '../../store/runStore.js';
import { RunStatusBadge } from './RunStatusBadge.jsx';

function OutputBlock({ title, content, tone = 'default' }) {
  const [copied, setCopied] = useState(false);

  if (!content) return null;

  const toneStyles = {
    default: 'border-border-default bg-code-bg text-stdout',
    stderr: 'border-rose-500/30 bg-rose-500/10 text-stderr',
    compile: 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200',
  };

  const titleStyles = {
    default: 'text-content-muted',
    stderr: 'text-danger',
    compile: 'text-warning',
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Failed to copy output');
    }
  };

  return (
    <div className={`rounded-lg border ${toneStyles[tone]}`}>
      <div className="flex items-center justify-between border-b border-border-default/60 px-3 py-1.5">
        <span className={`text-[11px] font-semibold uppercase tracking-wider ${titleStyles[tone]}`}>
          {title}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-content-muted transition-colors hover:bg-hover hover:text-content"
          aria-label={`Copy ${title}`}
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-xs leading-relaxed">
        {content}
      </pre>
    </div>
  );
}

export function OutputPanel({ isViewer, isRunning, isConnected, onRunAgain, onShareError }) {
  const currentRun = useRunStore((state) => state.currentRun);
  const activityNotice = useRunStore((state) => state.activityNotice);
  const clearOutput = useRunStore((state) => state.clearOutput);

  if (activityNotice && !currentRun) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border-default bg-surface text-content-muted">
          <Lock className="h-4 w-4" aria-hidden="true" />
        </div>
        <p className="text-sm font-medium text-content-muted">{activityNotice}</p>
        <p className="text-xs text-content-subtle">Output is private to the runner.</p>
      </div>
    );
  }

  if (!currentRun) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border-default bg-surface text-content-subtle">
          <Terminal className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-sm font-medium text-content-muted">Ready to run code</p>
        <p className="text-xs text-content-subtle">
          Click <span className="font-semibold text-emerald-400">Run</span> or press{' '}
          <kbd className="rounded border border-border-strong bg-surface px-1.5 py-0.5 font-mono text-[11px] text-content-muted">
            Ctrl+Enter
          </kbd>{' '}
          to execute the active file.
        </p>
      </div>
    );
  }

  const runnerName = currentRun.user?.name || currentRun.userId?.name || 'Collaborator';
  const isPending = currentRun.status === 'queued' || currentRun.status === 'running';
  const hasErrorOutput =
    (currentRun.status === 'failed' ||
      currentRun.status === 'timeout' ||
      currentRun.status === 'error') &&
    Boolean(currentRun.stderr || currentRun.compileOutput);
  const hasAnyOutput = Boolean(
    currentRun.compileOutput || currentRun.stdout || currentRun.stderr
  );

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default/80 bg-surface/40 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <RunStatusBadge status={currentRun.status} />
          <span className="font-medium text-content">
            {runnerName} &mdash; <span className="font-mono text-content-muted">{currentRun.entryFile}</span>
          </span>
          {currentRun.timeMs != null && (
            <span className="rounded bg-surface-2/80 px-1.5 py-0.5 font-mono text-[11px] text-content-muted">
              {currentRun.timeMs} ms
            </span>
          )}
          {currentRun.memoryKb != null && (
            <span className="rounded bg-surface-2/80 px-1.5 py-0.5 font-mono text-[11px] text-content-muted">
              {(currentRun.memoryKb / 1024).toFixed(1)} MB
            </span>
          )}
          {currentRun.exitCode != null && (
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                currentRun.exitCode === 0
                  ? 'bg-emerald-500/10 text-emerald-300'
                  : 'bg-rose-500/10 text-rose-300'
              }`}
            >
              exit {currentRun.exitCode}
            </span>
          )}
          {!currentRun.shared && (
            <span className="inline-flex items-center gap-1 rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-content-muted">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Private
            </span>
          )}
          {!isPending && (
            <span className="rounded bg-surface-2/70 px-1.5 py-0.5 text-[11px] text-content-muted">
              Ran in browser sandbox
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {hasErrorOutput && onShareError && (
            <button
              type="button"
              onClick={() => onShareError(currentRun)}
              className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/20"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Share error in chat</span>
            </button>
          )}
          {!isViewer && (
            <button
              type="button"
              onClick={() => onRunAgain?.()}
              disabled={isRunning || !isConnected}
              className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-surface-2/80 px-2 py-1 text-xs font-medium text-content transition-colors hover:bg-active disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Run again</span>
            </button>
          )}
          <button
            type="button"
            onClick={clearOutput}
            className="inline-flex items-center gap-1 rounded-md border border-border-default bg-surface px-2 py-1 text-xs text-content-muted transition-colors hover:bg-hover hover:text-content"
            aria-label="Clear output"
          >
            <Eraser className="h-3 w-3" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {activityNotice && (
          <div className="rounded-md border border-border-default bg-surface/70 px-3 py-1.5 text-xs text-content-muted">
            {activityNotice}
          </div>
        )}

        {isPending && !hasAnyOutput && (
          <div className="flex items-center gap-2 rounded-lg border border-accent/25 bg-accent/10 px-3 py-2.5 text-xs text-accent">
            <Play className="h-3.5 w-3.5 animate-pulse text-accent" aria-hidden="true" />
            <span>
              {currentRun.status === 'queued'
                ? currentRun.queuePosition
                  ? `Queued at position ${currentRun.queuePosition}...`
                  : 'Queued for execution...'
                : `${runnerName} is running ${currentRun.entryFile}...`}
            </span>
          </div>
        )}

        {currentRun.truncated && (
          <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Output truncated to fit the maximum output size limit.</span>
          </div>
        )}

        <OutputBlock title="Compile Output" content={currentRun.compileOutput} tone="compile" />
        <OutputBlock title="Stdout" content={currentRun.stdout} tone="default" />
        <OutputBlock title="Stderr" content={currentRun.stderr} tone="stderr" />

        {!isPending && !hasAnyOutput && (
          <div className="rounded-lg border border-border-default/80 bg-surface/40 px-3 py-4 text-center text-xs text-content-subtle">
            No output
          </div>
        )}
      </div>
    </div>
  );
}

