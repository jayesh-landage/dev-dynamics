import { History, Lock } from 'lucide-react';
import toast from 'react-hot-toast';
import { useRunStore } from '../../store/runStore.js';
import { RunStatusBadge } from './RunStatusBadge.jsx';

function formatTimeAgo(dateStr) {
  if (!dateStr) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function RunHistory({ roomId }) {
  const history = useRunStore((state) => state.history);
  const isLoadingHistory = useRunStore((state) => state.isLoadingHistory);
  const currentRunId = useRunStore((state) => state.currentRun?._id);
  const selectRun = useRunStore((state) => state.selectRun);

  const handleSelect = async (runId) => {
    try {
      await selectRun(roomId, runId);
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to load run details');
    }
  };

  if (isLoadingHistory && history.length === 0) {
    return (
      <div className="space-y-2 p-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-12 animate-pulse rounded-lg bg-surface-2/60" />
        ))}
      </div>
    );
  }

  if (history.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <History className="h-6 w-6 text-content-subtle" aria-hidden="true" />
        <p className="text-sm font-medium text-content-muted">No runs yet</p>
        <p className="text-xs text-content-subtle">Recent executions in this room will appear here.</p>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-2">
      <div className="space-y-1.5">
        {history.map((run) => {
          const runnerName = run.user?.name || run.userId?.name || 'Collaborator';
          const isSelected = run._id === currentRunId;

          return (
            <button
              key={run._id}
              type="button"
              onClick={() => handleSelect(run._id)}
              className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                isSelected
                  ? 'border-indigo-500/40 bg-indigo-500/10'
                  : 'border-border-default/80 bg-surface/40 hover:bg-hover/60'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <RunStatusBadge status={run.status} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-content">
                    <span className="truncate font-mono">{run.entryFile}</span>
                    {!run.shared && (
                      <Lock className="h-3 w-3 shrink-0 text-content-subtle" aria-label="Private run" />
                    )}
                  </div>
                  <p className="truncate text-[11px] text-content-muted">
                    {runnerName} &middot; {formatTimeAgo(run.createdAt)}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right font-mono text-[11px] text-content-muted">
                {run.timeMs != null ? `${run.timeMs} ms` : '—'}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

