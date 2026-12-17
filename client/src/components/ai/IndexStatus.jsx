import { AlertCircle, CheckCircle2, Database, Loader2, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { useRagStore } from '../../store/ragStore.js';
import { Tooltip } from '../ui/Tooltip.jsx';

function formatRelativeTime(dateStr) {
  if (!dateStr) return 'never';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function IndexStatus({ roomId, isViewer }) {
  const indexStatus = useRagStore((state) => state.indexStatus);
  const isTriggeringIndex = useRagStore((state) => state.isTriggeringIndex);
  const triggerIndex = useRagStore((state) => state.triggerIndex);

  const status = indexStatus?.status || 'idle';
  const mode = indexStatus?.mode || 'keyword';
  const filesIndexed = indexStatus?.filesIndexed ?? 0;
  const chunksIndexed = indexStatus?.chunksIndexed ?? 0;
  const lastIndexedAt = indexStatus?.lastIndexedAt;
  const lastError = indexStatus?.lastError;

  const isIndexing = status === 'indexing' || isTriggeringIndex;
  const isError = status === 'error';

  const handleReindex = async () => {
    try {
      await triggerIndex(roomId, true);
      toast.success('Re-indexing started');
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to trigger re-index');
    }
  };

  const summaryText = isIndexing
    ? 'Indexing codebase...'
    : isError
    ? `Index error${lastError ? `: ${lastError}` : ''}`
    : `Index (${mode}): ${filesIndexed} files / ${chunksIndexed} chunks, updated ${formatRelativeTime(lastIndexedAt)}`;

  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
        isError
          ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          : isIndexing
          ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-200'
          : 'border-border-default bg-surface/70 text-content-muted'
      }`}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        {isIndexing ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-indigo-400" aria-hidden="true" />
        ) : isError ? (
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
        ) : chunksIndexed > 0 ? (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
        ) : (
          <Database className="h-3.5 w-3.5 shrink-0 text-content-subtle" aria-hidden="true" />
        )}
        <span className="truncate" title={summaryText}>
          {summaryText}
        </span>
      </div>

      {!isViewer && (
        <Tooltip content="Force re-index room" position="left">
          <button
            type="button"
            disabled={isIndexing}
            onClick={handleReindex}
            aria-label="Re-index room"
            className="inline-flex shrink-0 items-center gap-1 rounded border border-border-strong/80 bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-content transition-colors hover:bg-active disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${isIndexing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Re-index</span>
          </button>
        </Tooltip>
      )}
    </div>
  );
}

